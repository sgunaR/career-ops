import { BaseScraper } from '../scraper-base.mjs';
import { sleep } from '../browser.mjs';
import { jobFromFindjobsRow, tagToProfileTagsParam } from '../cutshort-tags.mjs';

/**
 * Cutshort. The site's own search box goes to
 *   /search-jobs?free_text=<what you typed>       e.g. "full stack developer jobs in Pune"
 * (server-rendered, top 10 results per query, no paging). The old /jobs?search=… URL is only
 * a directory of job categories and never shows search results. Blank cutshort_location =
 * all of India; a city is added to the query the way the site's own example does
 * ("Android jobs in Pune").
 */
class CutshortScraper extends BaseScraper {
  name = 'cutshort';
  baseUrl = 'https://cutshort.io';

  /** @param {{ location?: string, profileUrl?: string }} [opts] */
  constructor(opts = {}) {
    super();
    this.location = String(opts.location || '').trim();
    this.profileUrl = String(opts.profileUrl || 'https://cutshort.io/profile/all-jobs').replace(
      /\?.*$/,
      '',
    );
  }

  buildProfileTagUrl(tag) {
    const param = tagToProfileTagsParam(tag);
    return `${this.profileUrl}?tags=${encodeURIComponent(param)}`;
  }

  buildPublicCategoryUrl(slugOrUrl) {
    const s = String(slugOrUrl).trim();
    if (/^https?:\/\//i.test(s)) return s;
    const slug = s.replace(/^\/+/, '').replace(/^jobs\//, '');
    return `${this.baseUrl}/jobs/${slug}`;
  }

  getJobListSelector() {
    return 'a[href*="/job/"]';
  }

  buildSearchUrl(keywords) {
    let text = keywords.join(' ');
    if (this.location && !/^(india|all)$/i.test(this.location)) text += ` jobs in ${this.location}`;
    // hiringActivityOnJob=1-days matches Cutshort's "1 day" hiring-activity filter.
    return `${this.baseUrl}/search-jobs?free_text=${encodeURIComponent(text)}&hiringActivityOnJob=1-days`;
  }

  async isLoggedIn(page) {
    const sels = ['a[href*="/profile"]', '[class*="Avatar"]', 'button[aria-label*="profile" i]'];
    for (const sel of sels) {
      if (await page.$(sel)) return true;
    }
    return false;
  }

  /**
   * Navigate to the candidate jobs area — session cookies live in the browser profile, not on about:blank.
   * @returns {Promise<{ loggedIn: boolean, finalUrl: string, jobLinkCount: number }>}
   */
  async probeSession(page) {
    const target = `${this.baseUrl}/profile/recommended-jobs`;
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(2000);
    const finalUrl = page.url();
    if (/login|sign-?in|signup|register|auth/i.test(finalUrl)) {
      return { loggedIn: false, finalUrl, jobLinkCount: 0 };
    }
    const jobLinkCount = await page.locator('a[href*="/job/"]').count();
    const onProfile = /\/profile\//i.test(finalUrl);
    const markers = await this.isLoggedIn(page);
    const body = await page.locator('body').innerText().catch(() => '');
    const marketingLanding =
      /job search for the chatgpt era/i.test(body) &&
      /every 3rd product engineer/i.test(body) &&
      jobLinkCount === 0;
    const loggedIn = (onProfile || markers) && !marketingLanding && (jobLinkCount > 0 || markers);
    return { loggedIn, finalUrl, jobLinkCount };
  }

  async parseJobCards(page) {
    return page.evaluate(() => {
      const out = [];
      const seen = new Set();
      for (const a of document.querySelectorAll('a[href*="/job/"]')) {
        const url = a.href.split('?')[0];
        if (seen.has(url)) continue;
        seen.add(url);
        let card = a;
        for (let i = 0; i < 8 && card.parentElement; i++) {
          card = card.parentElement;
          const t = card.innerText || '';
          if (t.includes('Apply now') || t.includes('Posted by') || /\d\s*-\s*\d+\s*yrs?/i.test(t)) break;
        }
        while (
          card.parentElement &&
          card.parentElement.querySelectorAll('a[href*="/job/"]').length &&
          new Set([...card.parentElement.querySelectorAll('a[href*="/job/"]')].map((x) => x.href.split('?')[0]))
            .size === 1
        ) {
          card = card.parentElement;
        }
        const title = a.innerText.replace(/\s+/g, ' ').trim();
        const anchors = [...card.querySelectorAll('a')]
          .map((x) => x.innerText.replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        let company = anchors.find((t) => t !== title && !/^apply now$/i.test(t)) || '';
        const body = card.innerText || '';
        const atLine = body.match(/\n\s*at\s+([^\n·]+)/i);
        if (atLine && !company) company = atLine[1].trim();
        const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
        const at = lines.findIndex((l) => /^apply now$/i.test(l));
        // Feed cards show "Save for later" between "Apply now" and the place.
        const next =
          at >= 0 ? lines.slice(at + 1, at + 3).find((l) => !/^save for later$/i.test(l)) || '' : '';
        let location = /yrs|lpa|₹|\d/.test(next) ? '' : next;
        const locLine = body.match(
          /(Hyderabad|Bengaluru \(Bangalore\)|Bangalore|Mumbai|Pune|Chennai|Gurugram|Remote[^·\n]*)(?:\s*·|$)/i,
        );
        if (!location && locLine) location = locLine[1].trim();
        const expM = body.match(
          /\b\d{1,2}\s*-\s*\d{1,2}\s*yrs?\b|\b\d{1,2}\s*\+\s*yrs?\b|\b\d{1,2}yrs\+/gi,
        );
        let experienceText = expM ? expM[0] : undefined;
        if (!experienceText) {
          const dotLine = body.match(/·\s*(\d{1,2}\s*-\s*\d{1,2}\s*yrs?|\d{1,2}yrs\+|\d{1,2}\s*\+\s*yrs?)\s*·/i);
          if (dotLine) experienceText = dotLine[1].replace(/\s+/g, ' ').trim();
        }
        if (title) out.push({ url, title, company, location, experienceText });
      }
      return out;
    });
  }

  /**
   * @param {import('playwright').Page} page
   * @param {string} listUrl
   * @param {{ note?: string }} [meta]
   */
  async scrapeListingUrl(page, listUrl, meta = {}) {
    const jobs = [];
    const errors = [];
    try {
      console.log(`[${this.name}] ${listUrl}${meta.note ? ` (${meta.note})` : ''}`);
      await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      try {
        await page.waitForSelector(this.getJobListSelector(), { timeout: 20_000 });
      } catch {
        console.log(`[${this.name}] no listings`);
        return { jobs, errors };
      }
      await sleep(1500);
      const cards = await this.parseJobCards(page);
      console.log(`[${this.name}] ${cards.length} cards`);
      for (const c of cards) {
        jobs.push({ source: this.name, ...c, cutshortList: meta.note || '' });
      }
    } catch (err) {
      errors.push(err.message);
    }
    return { jobs, errors };
  }

  async scrapeSearch(page, options) {
    const searchUrl = this.buildSearchUrl(options.keywords);
    return this.scrapeListingUrl(page, searchUrl, { note: options.keywords?.join(' ') });
  }

  async scrapeProfileTag(page, tag, opts = {}) {
    if (opts.lazyScroll) {
      return this.scrapeProfileLazyScroll(page, this.buildProfileTagUrl(tag), {
        note: `profile-tag:${tag}`,
        ...opts,
      });
    }
    return this.scrapeListingUrl(page, this.buildProfileTagUrl(tag), { note: `profile-tag:${tag}` });
  }

  /**
   * Logged-in all-jobs feed: one URL, jobs load as you scroll (no URL page=2).
   * @param {import('playwright').Page} page
   * @param {string} listUrl
   * @param {{ note?: string, maxScrollRounds?: number, scrollPauseMs?: number, stagnantLimit?: number }} [opts]
   */
  async scrapeProfileLazyScroll(page, listUrl, opts = {}) {
    const jobs = [];
    const errors = [];
    const maxRounds = Math.max(5, Number(opts.maxScrollRounds) || 50);
    const pauseMs = Number(opts.scrollPauseMs) || 1500;
    const stagnantLimit = Number(opts.stagnantLimit) || 5;
    const tagNote = opts.note || 'profile-lazy';
    try {
      console.log(`[${this.name}] lazy-scroll ${listUrl} (${tagNote})`);
      await page.goto(listUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await sleep(2000);
      /** @type {Map<string, object>} */
      const byUrl = new Map();
      let stagnant = 0;
      for (let round = 0; round < maxRounds && stagnant < stagnantLimit; round++) {
        const before = byUrl.size;
        try {
          await page.waitForSelector(this.getJobListSelector(), { timeout: round === 0 ? 25_000 : 8_000 });
        } catch {
          if (round === 0) console.log(`[${this.name}] no listings yet (${tagNote})`);
        }
        const cards = await this.parseJobCards(page);
        for (const c of cards) {
          if (c.url) byUrl.set(c.url, c);
        }
        const showing = await page
          .locator('body')
          .innerText()
          .then((t) => {
            const m = t.match(/Showing\s+([\d,]+)\s+/i);
            return m ? m[1].replace(/,/g, '') : '';
          })
          .catch(() => '');
        await page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
          const cards = document.querySelectorAll('a[href*="/job/"]');
          const last = cards[cards.length - 1];
          if (last) last.scrollIntoView({ block: 'end' });
        });
        await sleep(pauseMs);
        if (byUrl.size === before) stagnant++;
        else stagnant = 0;
        console.log(
          `[${this.name}] scroll ${round + 1}/${maxRounds} | cards ${byUrl.size}${showing ? ` (feed ~${showing})` : ''}`,
        );
        if (showing && byUrl.size >= Number(showing)) break;
      }
      for (const c of byUrl.values()) {
        jobs.push({ source: this.name, ...c, cutshortList: tagNote });
      }
      console.log(`[${this.name}] lazy-scroll collected ${jobs.length} jobs (${tagNote})`);
    } catch (err) {
      errors.push(err.message);
    }
    return { jobs, errors };
  }

  async scrapePublicCategory(page, slugOrUrl) {
    return this.scrapeListingUrl(page, this.buildPublicCategoryUrl(slugOrUrl), {
      note: `public:${slugOrUrl}`,
    });
  }

  /**
   * Logged-in feed: /findjobs/q?page=N&tags=<combined> (page_size 5 server-side).
   * @param {import('playwright').Page} page
   * @param {string} combinedTagsParam — value of ?tags= (hyphen-joined, underscores in each tag)
   * @param {{ maxPages?: number, note?: string }} [opts]
   */
  async scrapeFindjobsByCombinedTags(page, combinedTagsParam, opts = {}) {
    const jobs = [];
    const errors = [];
    const maxPages = Math.max(1, Number(opts.maxPages) || 1);
    const tagNote = opts.note || 'profile-combined-tags';
    try {
      await page.goto(`${this.profileUrl}?tags=${encodeURIComponent(combinedTagsParam)}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60_000,
      });
      await sleep(1500);
      let totalCount = null;
      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const payload = await page.evaluate(
          async ({ tags, pageNum: p }) => {
            const q = new URLSearchParams({ page: String(p), tags });
            const r = await fetch(`/findjobs/q?${q}`);
            if (!r.ok) return { error: `findjobs ${r.status}`, results: [], total_count: 0 };
            return r.json();
          },
          { tags: combinedTagsParam, pageNum },
        );
        if (payload.error) {
          errors.push(payload.error);
          break;
        }
        if (totalCount == null) totalCount = payload.total_count ?? 0;
        const rows = payload.results || [];
        console.log(
          `[${this.name}] findjobs page ${pageNum}/${maxPages} → ${rows.length} rows (total ~${totalCount})`,
        );
        for (const row of rows) {
          const card = jobFromFindjobsRow(row);
          if (!card.url || !card.title) continue;
          jobs.push({ source: this.name, ...card, cutshortList: tagNote });
        }
        if (rows.length === 0) break;
        if (pageNum < maxPages) await sleep(800);
      }
      console.log(`[${this.name}] findjobs collected ${jobs.length} jobs (${tagNote})`);
    } catch (err) {
      errors.push(err.message);
    }
    return { jobs, errors };
  }

  async parseJobCard() {
    return {};
  }
}

export function createCutshortScraper(config = {}) {
  return new CutshortScraper({
    location: config.cutshort_location,
    profileUrl: config.cutshort_profile_url,
  });
}

export const cutshortScraper = createCutshortScraper();
