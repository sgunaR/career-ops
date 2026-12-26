import { BaseScraper } from '../scraper-base.mjs';
import { sleep, jitteredDelay } from '../browser.mjs';
import { parseRelativeAge } from '../dates.mjs';
import { createPageStop } from '../page-stop.mjs';

/**
 * Peerlist role feeds: `/jobs/role/<slug>` with `?roleName=<slug>&page=N` (N≥2).
 * No site location filter — india-scan keeps India / worldwide-remote rows when peerlist_india_only.
 */
const ROLES = [
  [/full.?stack/, 'full-stack-engineer'],
  [/front.?end/, 'frontend-engineer'],
  [/back.?end/, 'backend-engineer'],
  [/site reliab|\bsre\b/, 'site-reliability-engineer'],
  [/devops/, 'devops'],
  [/cloud engineer|\bcloud\b/, 'cloud-engineer'],
  [/security|cyber/, 'security-engineer'],
  [/machine learning|\bml\b|llm|data scien/, 'machine-learning-engineer'],
  [/\bai\b|artificial/, 'ai-engineer'],
  [/data eng/, 'data-engineer'],
  [/architect/, 'software-architect'],
  [/qa|test/, 'qa-engineer'],
];

const INDIA_OK = /india|anywhere|worldwide|global|apac|asia|remote$|^remote\b(?!\s*\()/i;

/** @param {string} raw */
export function normalizePeerlistRoleSlug(raw) {
  let s = String(raw || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^jobs\/role\//, '')
    .replace(/\?.*$/, '')
    .replace(/\/.*$/, '');
  return s;
}

class PeerlistScraper extends BaseScraper {
  name = 'peerlist';
  baseUrl = 'https://peerlist.io';

  /** @param {{ indiaOnly?: boolean }} [opts] */
  constructor(opts = {}) {
    super();
    this.indiaOnly = opts.indiaOnly !== false;
  }

  getJobListSelector() {
    return 'a[href*="/company/"][href*="/careers/"]';
  }

  roleSlug(keywords) {
    const q = keywords.join(' ').toLowerCase();
    for (const [re, slug] of ROLES) if (re.test(q)) return slug;
    return 'software-engineer';
  }

  /** @param {string} roleSlug @param {number} pageNum */
  buildRoleUrl(roleSlug, pageNum) {
    const slug = normalizePeerlistRoleSlug(roleSlug);
    const base = `${this.baseUrl}/jobs/role/${slug}`;
    if (!pageNum || pageNum <= 1) return base;
    const params = new URLSearchParams({ roleName: slug, page: String(pageNum) });
    return `${base}?${params.toString()}`;
  }

  buildSearchUrl(keywords, pageNum = 1) {
    return this.buildRoleUrl(this.roleSlug(keywords), pageNum);
  }

  getLoginUrl() {
    return `${this.baseUrl}/login`;
  }

  async isLoggedIn(page) {
    const sels = ['a[href*="/@"]', 'img[alt*="avatar" i]', 'button[aria-label*="profile" i]'];
    for (const sel of sels) {
      if (await page.$(sel)) return true;
    }
    return false;
  }

  async readRows(page) {
    return page.evaluate(() => {
      const out = [];
      const seen = new Set();
      for (const a of document.querySelectorAll('a[href*="/company/"][href*="/careers/"]')) {
        const href = (a.getAttribute('href') || '').split('?')[0];
        if (!href || seen.has(href)) continue;
        seen.add(href);
        const lines = (a.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean);
        const head = lines[0] || '';
        const at = head.lastIndexOf(' at ');
        const title = at > 0 ? head.slice(0, at) : head;
        const company = at > 0 ? head.slice(at + 4) : '';
        const locLine = lines.find((l) => /(remote|in-office|hybrid)/i.test(l)) || '';
        const meta = locLine.split(/[•·]/)[0].trim();
        let experiencePart = /[•·]/.test(locLine)
          ? locLine.split(/[•·]/).slice(1).join('•').trim()
          : '';
        // YoE only on some cards ("Remote (India) • 4+ years"); internships often omit it — keep those.
        if (!experiencePart) {
          const yoeRe =
            /\b\d{1,2}\s*\+\s*(?:yrs?|years?)\b|\b\d{1,2}\s*[-–—]\s*\d{1,2}\s*(?:yrs?|years?)\b/i;
          const yoeLine = lines.find((l) => yoeRe.test(l));
          if (yoeLine) experiencePart = (yoeLine.match(yoeRe) || [])[0] || '';
        }
        const postedAtText = lines.find((l) => /^\d+\s*(d|h|w|mo)\s*ago$/i.test(l));
        if (title) {
          out.push({
            href,
            title,
            company,
            location: meta.replace(/^(In-Office|Hybrid)\s*/i, ''),
            experienceText: experiencePart || undefined,
            postedAtText,
          });
        }
      }
      return out;
    });
  }

  /**
   * @param {import('playwright').Page} page
   * @param {Awaited<ReturnType<PeerlistScraper['readRows']>>} rows
   * @param {Set<string>} seenUrls
   * @param {{ role?: string }} [meta]
   */
  rowsToJobs(rows, seenUrls, meta = {}) {
    const jobs = [];
    let dropped = 0;
    for (const r of rows) {
      if (this.indiaOnly && r.location && !INDIA_OK.test(r.location)) {
        dropped++;
        continue;
      }
      const url = `${this.baseUrl}${r.href}`;
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      jobs.push({
        source: this.name,
        url,
        title: r.title,
        company: r.company || undefined,
        location: r.location || 'Remote',
        experienceText: r.experienceText,
        postedAt: parseRelativeAge(r.postedAtText),
        peerlistRole: meta.role,
      });
    }
    return { jobs, dropped };
  }

  async prepareListingPage(page) {
    const title = await page.title();
    if (/just a moment/i.test(title)) {
      console.log(`[${this.name}] Cloudflare challenge — complete in headed browser / re-login`);
      await sleep(8000);
    }
    try {
      await page.waitForSelector(this.getJobListSelector(), { timeout: 15_000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * @param {import('playwright').Page} page
   * @param {string} roleSlug
   * @param {{ maxPages?: number, requestDelayMs?: number }} options
   */
  async scrapeRole(page, roleSlug, options) {
    const jobs = [];
    const errors = [];
    const seen = new Set();
    const slug = normalizePeerlistRoleSlug(roleSlug);
    let totalRows = 0;
    let droppedIndia = 0;
    /** URLs still worth reading on: open to India, not seen before, not too old. */
    const useful = new Set();
    const stopAfter = createPageStop({ isKnown: options.isKnown && ((url) => !useful.has(url)) });

    for (let pageNum = 1; pageNum <= (options.maxPages || 1); pageNum++) {
      try {
        const searchUrl = this.buildRoleUrl(slug, pageNum);
        console.log(`[${this.name}] page ${pageNum}: ${searchUrl}`);
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await sleep(3000);

        if (!(await this.prepareListingPage(page))) {
          console.log(`[${this.name}] no listings (page ${pageNum})`);
          break;
        }

        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
        await sleep(800);

        const rows = await this.readRows(page);
        console.log(`[${this.name}] ${rows.length} rows (role:${slug})`);
        if (!rows.length) break;

        totalRows += rows.length;
        const batch = this.rowsToJobs(rows, seen, { role: slug });
        droppedIndia += batch.dropped;
        jobs.push(...batch.jobs);
        for (const j of batch.jobs) {
          if (!options.isKnown?.(j.url) && !options.isTooOld?.(j.postedAt)) useful.add(j.url);
        }
        const stopReason = stopAfter(rows.map((r) => `${this.baseUrl}${r.href}`));
        if (stopReason) {
          console.log(`[${this.name}] stop after page ${pageNum}: ${stopReason}`);
          break;
        }

        const delay = jitteredDelay(options.requestDelayMs ?? 2500);
        if (delay) await sleep(delay);
      } catch (err) {
        errors.push(`page ${pageNum}: ${err.message}`);
        break;
      }
    }

    if (totalRows) {
      console.log(
        `[${this.name}] role ${slug}: ${jobs.length} kept, ${droppedIndia} outside India dropped (${totalRows} row reads)`,
      );
    }
    return { jobs, errors };
  }

  async scrapeSearch(page, options) {
    const slug = this.roleSlug(options.keywords);
    return this.scrapeRole(page, slug, options);
  }

  async parseJobCard() {
    return {};
  }
}

export function createPeerlistScraper(config = {}) {
  return new PeerlistScraper({ indiaOnly: config.peerlist_india_only });
}

export const peerlistScraper = createPeerlistScraper();