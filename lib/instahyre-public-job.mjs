// @ts-check
/**
 * Instahyre public job JSON (no login). Search list cards omit YoE; each job exposes
 * workex_min / workex_max at GET /api/v1/employer_public_jobs/:id/
 */

const API_BASE = 'https://www.instahyre.com/api/v1/employer_public_jobs';
const ALLOWED_HOSTS = new Set(['www.instahyre.com', 'instahyre.com']);
const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** @type {Map<string, { min: number, max: number|null, experienceText: string }|null>} */
const workexCache = new Map();

export function clearInstahyreWorkexCache() {
  workexCache.clear();
}

/**
 * @param {string} jobId
 * @returns {{ min: number, max: number|null, experienceText: string }|null|undefined}
 */
export function getCachedInstahyreWorkex(jobId) {
  const id = String(jobId).replace(/\D/g, '');
  if (!id) return undefined;
  if (!workexCache.has(id)) return undefined;
  return workexCache.get(id) ?? null;
}

/**
 * @param {string} jobId
 * @param {{ min: number, max: number|null, experienceText: string }|null} value
 */
function setCachedInstahyreWorkex(jobId, value) {
  const id = String(jobId).replace(/\D/g, '');
  if (!id) return;
  workexCache.set(id, value);
}

/**
 * @param {string} url
 * @returns {string|null}
 */
export function instahyreJobIdFromUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) return null;
  const m = parsed.pathname.match(/\/job-(\d+)(?:-|$)/i);
  return m ? m[1] : null;
}

/**
 * @param {string} jobId
 * @returns {string}
 */
export function instahyrePublicJobApiUrl(jobId) {
  return `${API_BASE}/${jobId}/`;
}

/**
 * @param {{ workex_min?: unknown, workex_max?: unknown }} json
 * @returns {{ min: number, max: number|null, experienceText: string }|null}
 */
export function workexFromInstahyreJson(json) {
  const min = json?.workex_min;
  const max = json?.workex_max;
  if (typeof min !== 'number' || !Number.isFinite(min) || min < 0) return null;
  if (typeof max !== 'number' || !Number.isFinite(max) || max < min) {
    if (min === 0) return { min: 0, max: 0, experienceText: 'Fresher' };
    return { min, max: null, experienceText: `${min}+ years` };
  }
  if (min === 0 && max === 0) return { min: 0, max: 0, experienceText: 'Fresher' };
  return { min, max, experienceText: `${min}-${max} years` };
}

function retryAfterMs(res) {
  const raw = res.headers.get('retry-after');
  if (!raw) return null;
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) return Math.min(sec * 1000, 60_000);
  return null;
}

/**
 * @param {string} jobId
 * @param {{ timeoutMs?: number, retries?: number, onRateLimited?: () => void }} [opts]
 * @returns {Promise<{ min: number, max: number|null, experienceText: string }|null>}
 */
export async function fetchInstahyreWorkex(jobId, opts = {}) {
  const id = String(jobId).replace(/\D/g, '');
  if (!id) return null;
  const cached = getCachedInstahyreWorkex(id);
  if (cached !== undefined) return cached;

  const timeoutMs = opts.timeoutMs ?? 12_000;
  const retries = Math.min(Math.max(opts.retries ?? 4, 1), 6);
  /** @type {{ min: number, max: number|null, experienceText: string }|null} */
  let result = null;

  for (let attempt = 0; attempt < retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(instahyrePublicJobApiUrl(id), {
        headers: { Accept: 'application/json', 'User-Agent': DEFAULT_UA },
        signal: ac.signal,
        redirect: 'follow',
      });
      // A wait longer than a scan can sit out (seen: 34 minutes) means the hourly allowance is used up.
      if (res.status === 429 && Number(res.headers.get('retry-after')) > 60) {
        opts.onRateLimited?.();
        return null;
      }
      if (res.status === 429 || res.status === 503) {
        const wait = retryAfterMs(res) ?? 1500 * (attempt + 1);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      if (!res.ok) break;
      const host = new URL(res.url).hostname;
      if (!ALLOWED_HOSTS.has(host)) break;
      const json = await res.json();
      const parsed = workexFromInstahyreJson(json);
      if (parsed) result = { min: parsed.min, max: parsed.max, experienceText: parsed.experienceText };
      break;
    } catch {
      if (attempt < retries - 1) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  setCachedInstahyreWorkex(id, result);
  return result;
}

/**
 * @param {import('playwright').Page} page
 * @param {string} jobUrl
 * @returns {Promise<string|null>}
 */
export async function readInstahyreWorkexFromDetailPage(page, jobUrl) {
  const id = instahyreJobIdFromUrl(jobUrl);
  if (!id) return null;
  const cached = getCachedInstahyreWorkex(id);
  if (cached?.experienceText) return cached.experienceText;

  await page.goto(jobUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(1200);
  const experienceText = await page.evaluate(() => {
    const norm = (document.body?.innerText || '').replace(/\s+/g, ' ');
    const range = norm.match(/\b(\d{1,2})\s*[-–]\s*(\d{1,2})\s*Years?\b/i);
    if (range) return `${range[1]}-${range[2]} years`;
    const plus = norm.match(/\b(\d{1,2})\+\s*Years?\b/i);
    if (plus) return `${plus[1]}+ years`;
    const minOnly = norm.match(/\b(\d{1,2})\+\s*years?\s+in\b/i);
    if (minOnly) return `${minOnly[1]}+ years`;
    return null;
  });
  if (experienceText) {
    const m = experienceText.match(/^(\d+)-(\d+)\s+years$/i);
    const p = experienceText.match(/^(\d+)\+\s+years$/i);
    const json =
      m != null
        ? { workex_min: Number(m[1]), workex_max: Number(m[2]) }
        : p != null
          ? { workex_min: Number(p[1]), workex_max: Number(p[1]) }
          : null;
    const parsed = json ? workexFromInstahyreJson(json) : null;
    if (parsed) {
      setCachedInstahyreWorkex(id, {
        min: parsed.min,
        max: parsed.max,
        experienceText: parsed.experienceText,
      });
    }
  }
  return experienceText;
}

/**
 * @template {{ url: string, experienceText?: string }} T
 * @param {import('playwright').Page} page
 * @param {T[]} jobs
 * @param {{ pauseMs?: number, onProgress?: (done: number, total: number) => void }} [opts]
 */
export async function enrichInstahyreJobsFromDetailPage(page, jobs, opts = {}) {
  const pauseMs = opts.pauseMs ?? 700;
  const todo = jobs.filter((j) => j.url && !j.experienceText);
  let done = 0;
  for (const job of todo) {
    const text = await readInstahyreWorkexFromDetailPage(page, job.url).catch(() => null);
    if (text) job.experienceText = text;
    done++;
    opts.onProgress?.(done, todo.length);
    if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return jobs;
}

/**
 * @template {{ url: string, experienceText?: string }} T
 * @param {T[]} jobs
 * @param {{ concurrency?: number, pauseMs?: number, onProgress?: (done: number, total: number) => void }} [opts]
 */
export async function enrichInstahyreJobsWithWorkex(jobs, opts = {}) {
  const concurrency = Math.min(Math.max(opts.concurrency ?? 2, 1), 4);
  const pauseMs = opts.pauseMs ?? 450;
  let cursor = 0;
  let done = 0;
  let rateLimited = false;

  async function worker() {
    while (cursor < jobs.length && !rateLimited) {
      const i = cursor++;
      const job = jobs[i];
      if (job.experienceText) {
        opts.onProgress?.(++done, jobs.length);
        continue;
      }
      const id = instahyreJobIdFromUrl(job.url);
      if (!id) {
        opts.onProgress?.(++done, jobs.length);
        continue;
      }
      const workex = await fetchInstahyreWorkex(id, {
        onRateLimited: () => {
          rateLimited = true;
        },
      });
      if (rateLimited && !workex) break;
      opts.onAnswered?.(job);
      if (workex) job.experienceText = workex.experienceText;
      if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
      opts.onProgress?.(++done, jobs.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  return jobs;
}