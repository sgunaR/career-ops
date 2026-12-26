import { BaseScraper } from '../scraper-base.mjs';
import { sleep, jitteredDelay } from '../browser.mjs';
import { createPageStop } from '../page-stop.mjs';
import { splitHiristHeading } from '../company-title.mjs';
import { parseRelativeAge } from '../dates.mjs';
import { hiristExpBandFromProfile } from '../../../../lib/card-years.mjs';
import { loadIndiaExperienceFilter } from '../config.mjs';

/** Map free-text keywords → Hirist category slug (…-jobs). */
function categoryFromKeywords(keywords) {
  const blob = keywords.join(' ').toLowerCase();
  if (/\b(sap|oracle|btp|cpi)\b/.test(blob)) return 'platform-engineering-sap-oracle-jobs';
  if (/\b(devops|sre|site reliability|platform engineer|cloud engineer|infrastructure engineer|ci\/?cd)\b/.test(blob)) {
    return 'devops-sre-jobs';
  }
  if (/\b(frontend|react|angular|vue)\b/.test(blob)) return 'frontend-development-jobs';
  if (/\b(full.?stack)\b/.test(blob)) return 'full-stack-jobs';
  if (/\b(mobile|android|ios|flutter)\b/.test(blob)) return 'mobile-applications-jobs';
  if (/\b(ai|ml|machine learning)\b/.test(blob)) return 'ai-ml-jobs';
  if (/\b(data|analytics|bi)\b/.test(blob)) return 'emerging-technologies-jobs';
  if (/\b(qa|quality|test)\b/.test(blob)) return 'quality-assurance-jobs';
  if (/\b(security|cyber)\b/.test(blob)) return 'cybersecurity-jobs';
  return 'backend-development-jobs';
}

/** @param {string} raw */
export function normalizeHiristCategorySlug(raw) {
  let s = String(raw || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^c\//, '')
    .replace(/\/.*$/, '');
  if (!s.endsWith('-jobs')) s = `${s.replace(/-+$/, '')}-jobs`;
  return s;
}

/**
 * Hirist category listings: `/c/{category}-jobs?ref=homepagecat&minexp=&maxexp=&loc=&posting=`.
 * The `/{category}-in-{city}` path ignores `posting=` (stale jobs still appear); always use `/c/` + loc.
 */
class HiristScraper extends BaseScraper {
  name = 'hirist';
  baseUrl = 'https://www.hirist.com';

  /**
   * @param {{ location?: string, minExp?: number, maxExp?: number, postingDays?: number }} [opts]
   */
  constructor(opts = {}) {
    super();
    const loc = String(opts.location || '').trim();
    this.location = /^(india|all|any)?$/i.test(loc) ? '' : loc;
    this.minExp = Number.isFinite(Number(opts.minExp)) ? Number(opts.minExp) : 0;
    this.maxExp = Number.isFinite(Number(opts.maxExp)) ? Math.min(30, Number(opts.maxExp)) : 30;
    this.postingDays = Number(opts.postingDays) > 0 ? Number(opts.postingDays) : 3;
  }
  /** Hard drop when card date is older than {@link postingDays} (Hirist URL posting= is unreliable). */
  enforcePostingFreshness = true;

  postingFreshnessCutoffMs(now = Date.now()) {
    return now - this.postingDays * 24 * 60 * 60 * 1000;
  }

  getJobListSelector() {
    return "div[data-testid^='job-list-'], a[href*='/j/']";
  }

  /** @param {string} categorySlug @param {number} pageNum */
  buildCategoryUrl(categorySlug, pageNum) {
    const category = normalizeHiristCategorySlug(categorySlug);
    const params = new URLSearchParams({
      ref: 'homepagecat',
      minexp: String(this.minExp),
      maxexp: String(this.maxExp),
      posting: String(this.postingDays),
    });
    if (this.location) params.set('loc', this.location);
    if (pageNum > 1) params.set('page', String(pageNum));
    return `${this.baseUrl}/c/${category}?${params.toString()}`;
  }

  buildSearchUrl(keywords, pageNum) {
    const cat = categoryFromKeywords(keywords);
    return this.buildCategoryUrl(cat, pageNum);
  }

  /** Keyword search bar URL (optional; categories mode is preferred). */
  buildTextSearchUrl(keywords, pageNum) {
    const query = keywords.join(' ').trim().toLowerCase().replace(/\s+/g, '-');
    const params = new URLSearchParams({
      minexp: String(this.minExp),
      maxexp: String(this.maxExp),
      posting: String(this.postingDays),
      ref: 'homepage',
      query,
    });
    if (this.location) params.set('loc', this.location);
    if (pageNum > 1) params.set('page', String(pageNum));
    else if (pageNum === 1) params.set('page', '0');
    return `${this.baseUrl}/search/${encodeURIComponent(query)}?${params.toString()}`;
  }

  async scrapeCategory(page, categorySlug, options) {
    return this.scrapeListingPages(page, (n) => this.buildCategoryUrl(categorySlug, n), {
      ...options,
      note: `category:${normalizeHiristCategorySlug(categorySlug)}`,
    });
  }

  async scrapeSearch(page, options) {
    return this.scrapeListingPages(page, (n) => this.buildSearchUrl(options.keywords, n), options);
  }

  /**
   * @param {import('playwright').Page} page
   * @param {(pageNum: number) => string} urlForPage
   * @param {{ maxPages?: number, requestDelayMs?: number, note?: string }} options
   */
  async scrapeListingPages(page, urlForPage, options) {
    const jobs = [];
    const errors = [];
    const seen = new Set();
    const tagNote = options.note || 'listing';
    let droppedStale = 0;
    let droppedNoDate = 0;
    const stopAfter = createPageStop({ isKnown: options.isKnown });

    for (let pageNum = 1; pageNum <= (options.maxPages || 1); pageNum++) {
      try {
        const searchUrl = urlForPage(pageNum);
        console.log(`[${this.name}] page ${pageNum}: ${searchUrl}`);
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await sleep(2500);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
        await sleep(1000);

        const batch = await this.readJobCards(page);
        console.log(`[${this.name}] ${batch.length} cards (${tagNote})`);
        if (!batch.length) break;

        for (const card of batch) {
          const j = card.company ? card : { ...card, ...splitHiristHeading(card.title) };
          let url = j.url.startsWith('http') ? j.url : `${this.baseUrl}${j.url}`;
          url = url.split('?')[0];
          if (seen.has(url) || !j.title) continue;
          const postedAt = parseRelativeAge(j.postedAtText);
          if (this.enforcePostingFreshness) {
            if (!postedAt) {
              droppedNoDate += 1;
              continue;
            }
            if (postedAt < this.postingFreshnessCutoffMs()) {
              droppedStale += 1;
              continue;
            }
          }
          seen.add(url);
          jobs.push({
            source: this.name,
            url,
            title: j.title,
            company: j.company,
            location: j.location,
            salary: j.salary,
            experienceText: j.experienceText,
            postedAt,
            hiristList: tagNote,
          });
        }

        const stopReason = stopAfter(batch.map((j) => j.url));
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

    if (this.enforcePostingFreshness && (droppedStale || droppedNoDate)) {
      console.log(
        `[${this.name}] freshness (≤${this.postingDays}d): dropped ${droppedStale} stale, ${droppedNoDate} without posted date`,
      );
    }

    return { jobs, errors };
  }

  async readJobCards(page) {
    return page.evaluate(() => {
      const byId = {};
      const ordered = [];
      for (const block of document.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const data = JSON.parse(block.textContent || '');
          if (data?.['@type'] !== 'ItemList') continue;
          for (const item of (data.itemListElement || []).sort((a, b) => (a.position || 0) - (b.position || 0))) {
            const url = item.url || item.item?.url;
            if (!url) continue;
            ordered.push(url);
            const m = String(url).match(/-(\d+)\/?$/);
            if (m) byId[m[1]] = url;
          }
        } catch {
          /* ignore */
        }
      }

      const out = [];
      const cards = document.querySelectorAll("div[data-testid^='job-list-']");
      cards.forEach((card, idx) => {
        const title = card.querySelector("[data-testid='job_title']")?.textContent?.trim();
        if (!title) return;
        const location = card.querySelector("[data-testid='job_location']")?.textContent?.trim();
        const salary = card.querySelector("[data-testid='job_salary']")?.textContent?.trim();
        const company =
          card.querySelector("[data-testid='job_company'], [data-testid='company_name']")?.textContent?.trim() ||
          card.querySelector('img[itemid]')?.getAttribute('alt')?.trim() ||
          undefined;
        const logo = card.querySelector('img[itemid]');
        const jid = logo?.getAttribute('itemid');
        let url = (jid && byId[jid]) || ordered[idx] || '';
        const linkEl = card.querySelector('a[href]');
        if (!url && linkEl?.href) url = linkEl.href;
        if (!url) return;
        const postedAtText =
          card.querySelector('[data-testid^="date_posted"]')?.textContent?.trim() ||
          (card.innerText.match(/posted\s+[a-z0-9 ]*?ago|just now|\btoday\b/i) || [])[0];
        const expM = (card.innerText || '').match(/\b\d{1,2}\s*-\s*\d{1,2}\s*yrs?\b|\b\d{1,2}\s*\+\s*yrs?\b/i);
        out.push({
          title,
          company,
          location,
          salary,
          url,
          postedAtText,
          experienceText: expM ? expM[0] : undefined,
        });
      });

      if (!out.length) {
        for (const a of document.querySelectorAll('a[href*="/j/"], a[href*="hirist.com/j"], a[href*="hirist.tech/j"]')) {
          const href = a.href || '';
          const title = a.textContent?.trim();
          if (title && href) out.push({ title, url: href.split('?')[0] });
        }
      }
      return out;
    });
  }

  async isLoggedIn(page) {
    const sels = ['a[href*="/profile"]', '[class*="avatar"]', 'button:has-text("Logout")'];
    for (const sel of sels) {
      try {
        if (await page.$(sel)) return true;
      } catch {
        /* ignore */
      }
    }
    return false;
  }

  async parseJobCard() {
    return {};
  }
}

export function createHiristScraper(config = {}) {
  const expCfg = loadIndiaExperienceFilter();
  const auto =
    expCfg.enabled && typeof expCfg.years === 'number'
      ? hiristExpBandFromProfile(expCfg.years, expCfg.stretchYears)
      : { minExp: 0, maxExp: config.hirist_max_exp ?? 30 };
  const minOverride = config.hirist_min_exp;
  const maxOverride = config.hirist_max_exp;
  const minExp =
    minOverride != null && minOverride !== '' && Number.isFinite(Number(minOverride))
      ? Number(minOverride)
      : auto.minExp;
  const maxExp =
    maxOverride != null && maxOverride !== '' && Number.isFinite(Number(maxOverride))
      ? Number(maxOverride)
      : auto.maxExp;
  const postingDays =
    Number(config.hirist_posting_days) > 0 ? Number(config.hirist_posting_days) : 3;
  const scraper = new HiristScraper({
    location: config.hirist_location,
    minExp,
    maxExp,
    postingDays,
  });
  scraper.enforcePostingFreshness = config.hirist_enforce_posting_freshness !== false;
  return scraper;
}

export const hiristScraper = createHiristScraper();