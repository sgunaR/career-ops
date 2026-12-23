/**
 * When slug-based ATS probes fail, harvest careers URLs from Levels + corporate
 * site guesses, then probe with the full provider registry (incl. Workday URLs).
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchText, makeHttpCtx } from '../providers/_http.mjs';
import { loadProviders, resolveProvider } from '../providers/_registry.mjs';
import { deriveSlug, parseWorkdayHint, resolveWorkday } from '../discover-ats.mjs';
import {
  extractCareersUrls,
  guessCorporateSeedUrls,
} from './careers-link-extract.mjs';

const CODE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROVIDERS_DIR = join(CODE_ROOT, 'providers');

const DEFAULT_MAX_PAGES = 3;
const DEFAULT_MAX_LINKS = 18;
const DEFAULT_HARVEST_CONCURRENCY = 5;

async function fetchPagesParallel(urls, ctx, concurrency = DEFAULT_HARVEST_CONCURRENCY) {
  const links = new Set();
  const fetched = [];
  let i = 0;
  async function worker() {
    while (i < urls.length) {
      const idx = i++;
      const pageUrl = urls[idx];
      try {
        const html = await fetchText(pageUrl, ctx, { timeout: 10_000 });
        fetched.push(pageUrl);
        for (const u of extractCareersUrls(html, pageUrl)) links.add(u);
      } catch {
        /* skip */
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, urls.length) }, () => worker()),
  );
  return { links, fetched };
}

/**
 * @param {object} company — { name, slug? }
 * @param {string} careersUrl
 * @param {object} ctx
 * @param {Map<string, object>} providers
 */
export async function probeCareersEntry(company, careersUrl, ctx, providers) {
  const entry = { name: company.name, careers_url: careersUrl };
  const hit = resolveProvider(entry, providers);
  if (!hit?.provider) return null;
  const provider = hit.provider;
  try {
    const jobs = await provider.fetch(entry, { ...ctx, maxPages: 1 });
    const jobCount = Array.isArray(jobs) ? jobs.length : 0;
    if (jobCount <= 0) return { status: 'empty', provider: provider.id };
    return {
      resolved: {
        name: company.name,
        vendor: provider.id,
        provider: provider.id,
        careers_url: careersUrl,
        jobCount,
        discoverMethod: 'deep-link',
      },
    };
  } catch (err) {
    return { status: 'error', error: err?.message || String(err) };
  }
}

/**
 * @param {string} query
 * @param {object} ctx
 * @returns {Promise<string[]>}
 */
async function searchCareersLinks(query, ctx) {
  if (process.env.CAREER_OPS_DEEP_DISCOVER_SEARCH === '0') return [];
  const q = encodeURIComponent(`${query} careers jobs apply`);
  const url = `https://lite.duckduckgo.com/lite/?q=${q}`;
  try {
    const html = await fetchText(url, ctx, { timeout: 14_000 });
    return extractCareersUrls(html, url).slice(0, 12);
  } catch {
    return [];
  }
}

/**
 * @param {{ name: string, slug?: string }} company
 * @param {{
 *   ctx?: object,
 *   providers?: Map<string, object>,
 *   includeWorkday?: boolean,
 *   maxPages?: number,
 *   maxLinks?: number,
 *   skipSearch?: boolean,
 *   harvestConcurrency?: number,
 * }} [opts]
 */
export async function deepDiscoverCompany(company, opts = {}) {
  const ctx = opts.ctx || makeHttpCtx({ timeout: 10_000 });
  const providers = opts.providers || (await loadProviders(PROVIDERS_DIR));
  const includeWorkday = opts.includeWorkday !== false;
  const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
  const maxLinks = opts.maxLinks ?? DEFAULT_MAX_LINKS;
  const harvestConcurrency = opts.harvestConcurrency ?? DEFAULT_HARVEST_CONCURRENCY;

  const slug = company.slug || deriveSlug(company.name);
  const levelsOnly = [
    `https://www.levels.fyi/companies/${encodeURIComponent(slug)}`,
    `https://www.levels.fyi/companies/${encodeURIComponent(slug)}/jobs`,
  ];
  const { links: levelsLinks, fetched: fetchedPages } = await fetchPagesParallel(
    levelsOnly,
    ctx,
    harvestConcurrency,
  );
  const links = new Set(levelsLinks);
  const corpSeeds = guessCorporateSeedUrls(slug).slice(0, maxPages);
  if (links.size < 4 && corpSeeds.length) {
    const corp = await fetchPagesParallel(corpSeeds, ctx, harvestConcurrency);
    for (const u of corp.links) links.add(u);
    fetchedPages.push(...corp.fetched);
  }

  const skipSearch = opts.skipSearch === true || process.env.CAREER_OPS_DEEP_DISCOVER_SEARCH === '0';
  if (!skipSearch && links.size < 6) {
    for (const u of await searchCareersLinks(company.name, ctx)) links.add(u);
  }

  const ordered = [...links].slice(0, maxLinks);
  const tried = [];

  for (const careersUrl of ordered) {
    tried.push(careersUrl);
    if (includeWorkday) {
      const coords = parseWorkdayHint({ ...company, careers_url: careersUrl });
      if (coords) {
        const wd = await resolveWorkday(company, coords, ctx);
        if (wd.resolved) {
          return {
            resolved: { ...wd.resolved, discoverMethod: 'deep-workday' },
            harvested: ordered,
            fetchedPages,
          };
        }
      }
    }
    let probeUrl = careersUrl;
    const ultiproBoard = careersUrl.match(/^(https:\/\/[^?]+?\/JobBoard\/[0-9a-f-]{36})\//i);
    if (ultiproBoard) probeUrl = `${ultiproBoard[1]}/`;
    const hit = await probeCareersEntry(company, probeUrl, ctx, providers);
    if (hit?.resolved) {
      return {
        resolved: { ...hit.resolved, careers_url: probeUrl },
        harvested: ordered,
        fetchedPages,
      };
    }
  }

  return {
    unresolved: true,
    slug,
    harvested: ordered,
    fetchedPages,
    tried,
  };
}
