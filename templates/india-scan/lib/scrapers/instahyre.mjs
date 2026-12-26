import { BaseScraper } from '../scraper-base.mjs';
import { sleep, jitteredDelay } from '../browser.mjs';
import { createPageStop } from '../page-stop.mjs';
import { splitInstahyreHeading } from '../company-title.mjs';
import { enrichInstahyreJobsWithWorkex } from '../../../../lib/instahyre-public-job.mjs';

/**
 * Instahyre — often Cloudflare-gated; works best after --login instahyre (persistent session).
 * The search page ignores `?q=` (it just lists all 13,000 jobs). What its own search box
 * produces is `?skills=<text>&search=true&offset=<n>[&location=<city>]`, so we use that.
 * Cities offered by the site: Bangalore, Gurgaon, Hyderabad, Work From Home (blank = all India).
 */
class InstahyreScraper extends BaseScraper {
  name = 'instahyre';
  baseUrl = 'https://www.instahyre.com';

  /** @param {{ location?: string }} [opts] */
  constructor(opts = {}) {
    super();
    this.location = String(opts.location || '').trim();
  }

  getJobListSelector() {
    return [
      'a[href*="/job-"]',
      '.opportunity-card',
      '.job-card',
      '[class*="OpportunityCard"]',
      '[class*="job-listing"]',
      '.search-result',
    ].join(', ');
  }

  buildSearchUrl(keywords, pageNum) {
    const q = new URLSearchParams({
      skills: keywords.join(' '),
      search: 'true',
      job_type: '0',
      company_size: '0',
      isLandingPage: 'true',
      offset: String((pageNum - 1) * 20),
    });
    if (this.location) q.set('location', this.location);
    return `${this.baseUrl}/search-jobs?${q}`;
  }

  async isLoggedIn(page) {
    const sels = [
      'a[href*="/candidate/"]',
      'a[href*="opportunities"]',
      '[class*="user-menu"]',
      '[class*="UserMenu"]',
      'img.avatar',
    ];
    for (const sel of sels) {
      if (await page.$(sel)) return true;
    }
    return false;
  }

  /** Job cards on the current page: real title / company / location, not the whole card text. */
  async readCards(page) {
    const cards = await page.evaluate(() => {
      const out = [];
      const seen = new Set();
      for (const link of document.querySelectorAll('a[href*="/job-"]')) {
        const href = link.href.split('?')[0];
        if (seen.has(href)) continue;
        seen.add(href);
        const card = link.closest('.container') || link.parentElement;
        const txt = (sel) => card.querySelector(sel)?.innerText.replace(/\s+/g, ' ').trim() || '';
        const title = txt('h2.company-name') || txt('.employer-job-name');
        if (!title) continue;
        const body = (card?.innerText || '').replace(/\s+/g, ' ');
        const expM = body.match(/\b\d{1,2}\s*[-–]\s*\d{1,2}\s*years?\b|\b\d{1,2}\+?\s*years?\s+exp/i);
        out.push({
          url: href,
          title,
          location: txt('.employer-chips-location').replace(/work from home/i, 'Remote (India)'),
          experienceText: expM ? expM[0] : undefined,
        });
      }
      return out;
    });
    return cards.map((c) => ({ ...c, ...splitInstahyreHeading(c.title, c.url) }));
  }

  async scrapeSearch(page, options) {
    const jobs = [];
    const errors = [];
    const seen = new Set();
    const stopAfter = createPageStop({ isKnown: options.isKnown });

    try {
      const searchUrl = this.buildSearchUrl(options.keywords, 1);
      console.log(`[${this.name}] ${searchUrl}`);
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await sleep(3500);

      const title = (await page.title()) || '';
      if (/just a moment|cloudflare|attention required|access denied/i.test(title)) {
        errors.push('Instahyre blocked (Cloudflare) — run --login instahyre in headed mode, then retry');
        return { jobs, errors };
      }

      // `offset=` in the URL is ignored on load: further pages come from the "Next »" button.
      for (let pageNum = 1; pageNum <= options.maxPages; pageNum++) {
        try {
          await page.waitForSelector('a[href*="/job-"]', { timeout: 15_000 });
        } catch {
          // Its rate limit shows as this banner on an otherwise normal, empty page.
          if (await page.getByText('Something went wrong. Please try again').first().isVisible().catch(() => false)) {
            errors.push('Instahyre rate-limited — try again in about half an hour');
          }
          console.log(`[${this.name}] no listings on page ${pageNum}`);
          break;
        }
        const cards = await this.readCards(page);
        console.log(`[${this.name}] page ${pageNum}: ${cards.length} cards`);
        for (const c of cards) {
          if (seen.has(c.url)) continue;
          seen.add(c.url);
          jobs.push({ source: this.name, ...c });
        }
        if (pageNum === options.maxPages) break;
        const stopReason = stopAfter(cards.map((c) => c.url));
        if (stopReason) {
          console.log(`[${this.name}] stop after page ${pageNum}: ${stopReason}`);
          break;
        }

        const firstBefore = cards[0]?.url;
        // <li><a rel="next" ng-click="openPage(…)">; its <li> is hidden (class "hidden") on the last page.
        const next = page.locator('li:not(.hidden) > a[rel="next"]').first();
        if (!(await next.count())) break;
        await next.scrollIntoViewIfNeeded().catch(() => {});
        await next.click().catch(() => {});
        try {
          await page.waitForFunction(
            (prev) => document.querySelector('a[href*="/job-"]')?.href.split('?')[0] !== prev,
            firstBefore,
            { timeout: 12_000 },
          );
        } catch {
          break; // last page (Next did nothing)
        }
        const delay = jitteredDelay(options.requestDelayMs ?? 2500);
        if (delay) await sleep(delay);
      }
    } catch (err) {
      errors.push(err.message);
    }

    if (jobs.length && options.fetchInstahyreYoe === true) {
      const before = jobs.filter((j) => j.experienceText).length;
      console.log(`[${this.name}] fetching workex from public API for ${jobs.length} jobs…`);
      await enrichInstahyreJobsWithWorkex(jobs, {
        concurrency: options.instahyreYoeConcurrency ?? 2,
        pauseMs: options.instahyreYoePauseMs ?? 450,
        onProgress: (done, total) => {
          if (done === total || done % 20 === 0) {
            console.log(`[${this.name}] workex API ${done}/${total}`);
          }
        },
      });
      const after = jobs.filter((j) => j.experienceText).length;
      console.log(`[${this.name}] workex resolved: ${after}/${jobs.length} (${before} from cards)`);
    }

    return { jobs, errors };
  }

  async parseJobCard() {
    return {};
  }
}

export function createInstahyreScraper(config = {}) {
  return new InstahyreScraper({ location: config.instahyre_location });
}

export const instahyreScraper = createInstahyreScraper();
