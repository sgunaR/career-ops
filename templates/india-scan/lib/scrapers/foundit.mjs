import { BaseScraper } from '../scraper-base.mjs';
import { sleep, jitteredDelay } from '../browser.mjs';
import { parseRelativeAge } from '../dates.mjs';
import { founditExperienceRangesFromBand } from '../../../../lib/card-years.mjs';
import { loadIndiaExperienceFilter } from '../config.mjs';

const FOUNDT_PAGE_SIZE = 20;

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Foundit (Monster India) — Akamai-protected; needs persistent headed/login profile.
 * Sidebar facets → query params (logged-in UI):
 *   jobCities, experienceRanges (min~max), jobFreshness
 */
class FounditScraper extends BaseScraper {
  name = 'foundit';
  baseUrl = 'https://www.foundit.in';

  /**
   * @param {{ cityPath?: string, locations?: string, jobCities?: string, experienceRanges?: string|null, jobFreshness?: number }} [opts]
   */
  constructor(opts = {}) {
    super();
    this.cityPath = opts.cityPath ?? '';
    /** Fallback when no jobCities (all-India). */
    this.locations = opts.locations ?? 'india';
    /** Sidebar Location checkbox value (preferred for city). */
    this.jobCities = opts.jobCities ?? '';
    this.experienceRanges = opts.experienceRanges ?? null;
    /** Sidebar Job freshness (1, 15, 30 days). */
    this.jobFreshness = Number(opts.jobFreshness) > 0 ? Number(opts.jobFreshness) : 1;
  }

  getJobListSelector() {
    return "a[href*='/job/'], h2.jobCardTitle, [class*='jobCard']";
  }

  /**
   * Foundit paginates in the path: …/devops-engineer-jobs, …/devops-engineer-jobs-2 (not ?start=).
   * @param {string[]} keywords
   * @param {number} pageNum 1-based
   */
  buildSearchUrl(keywords, pageNum) {
    const role = keywords.join(' ');
    const roleSlug = slug(role) || 'software-engineer';
    const qs = [
      `limit=${FOUNDT_PAGE_SIZE}`,
      `query=${encodeURIComponent(role)}`,
      `jobFreshness=${this.jobFreshness}`,
    ];
    if (pageNum === 1) {
      qs.push('queryDerived=true');
    }
    if (this.jobCities) {
      qs.push(`jobCities=${encodeURIComponent(this.jobCities)}`);
    } else {
      qs.push(`locations=${encodeURIComponent(this.locations)}`);
    }
    if (this.experienceRanges) {
      qs.push(`experienceRanges=${encodeURIComponent(this.experienceRanges)}`);
    }
    const query = qs.join('&');
    const inCity = this.cityPath && !this.jobCities ? `-in-${this.cityPath}` : '';
    const pagePath = pageNum > 1 ? `-${pageNum}` : '';
    return `${this.baseUrl}/search/${roleSlug}-jobs${inCity}${pagePath}?${query}`;
  }

  async gotoSearchPage(page, url) {
    let lastErr;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        return;
      } catch (err) {
        lastErr = err;
        if (attempt < 2 && /ERR_ABORTED|detached|Navigation/i.test(String(err.message))) {
          await sleep(2500);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  async readListMeta(page) {
    return page.evaluate(() => {
      const text = document.body?.innerText || '';
      const m = text.match(/Showing\s+([\d,]+)\s+Results/i);
      return { total: m ? Number(m[1].replace(/,/g, '')) : null };
    });
  }

  async readJobCards(page) {
    return page.evaluate(() => {
      const out = [];
      const seenHref = new Set();
      for (const lnk of document.querySelectorAll("a[href*='/job/']")) {
        const href = lnk.getAttribute('href') || '';
        if (!href || seenHref.has(href)) continue;
        let n = lnk;
        let card = null;
        for (let i = 0; i < 10; i++) {
          if (!n) break;
          if (n.tagName === 'DIV' && /rounded-2xl|jobCard|job-card/i.test(n.className || '')) {
            card = n;
            break;
          }
          n = n.parentElement;
        }
        if (!card) card = lnk.closest('div, article, li') || lnk;
        seenHref.add(href);
        const text = (sel) => {
          const e = card.querySelector(sel);
          return e ? (e.innerText || '').trim() : '';
        };
        const body = (card.innerText || '').replace(/\s+/g, ' ');
        const expM = body.match(/\b\d{1,2}\s*[-–]\s*\d{1,2}\s*yrs?\b|\b\d{1,2}\s*\+\s*yrs?\b/i);
        out.push({
          href,
          title: text('h2.jobCardTitle') || text('h2') || (lnk.innerText || '').trim(),
          company: text('span.jobCardCompany') || text("[class*='jobCardCompany']") || text("[class*='Company']"),
          location: text("[class*='jobCardLocation']") || text("[class*='Location']"),
          salary: text("[class*='Salary']") || text("[class*='salary']"),
          experienceText: expM ? expM[0] : undefined,
          postedAtText: (card.innerText.match(/posted\s+[a-z0-9 ]*?ago|just now|\btoday\b/i) || [])[0],
        });
      }
      return out;
    });
  }

  async isLoggedIn(page) {
    const sels = ['[class*="userProfile"]', 'a[href*="/seeker/"]', '[data-testid*="profile"]'];
    for (const sel of sels) {
      if (await page.$(sel)) return true;
    }
    return false;
  }

  async scrapeSearch(page, options) {
    const jobs = [];
    const errors = [];
    const seen = new Set();

    try {
      await page.goto(this.baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await sleep(2000);
    } catch {
      /* ignore */
    }

    /** @type {number|null} */
    let listTotal = null;

    for (let pageNum = 1; pageNum <= options.maxPages; pageNum++) {
      try {
        const offset = (pageNum - 1) * FOUNDT_PAGE_SIZE;
        if (pageNum > 1 && listTotal != null && listTotal <= offset) {
          console.log(`[${this.name}] skip page ${pageNum} (total ~${listTotal})`);
          break;
        }

        let searchUrl = this.buildSearchUrl(options.keywords, pageNum);
        console.log(`[${this.name}] page ${pageNum}: ${searchUrl}`);
        await this.gotoSearchPage(page, searchUrl);
        await sleep(pageNum === 1 ? 3500 : 4500);

        const title = await page.title();
        if (/access denied/i.test(title || '')) {
          errors.push('Foundit Access Denied — try --login foundit or headed mode');
          break;
        }

        const meta = await this.readListMeta(page);
        if (meta.total != null) listTotal = meta.total;

        await page.waitForSelector(this.getJobListSelector(), { timeout: pageNum === 1 ? 20_000 : 12_000 }).catch(() => {});
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
        await sleep(1500);

        const cards = await this.readJobCards(page);

        const totalNote = listTotal != null ? ` (site total ~${listTotal})` : '';
        console.log(`[${this.name}] ${cards.length} cards${totalNote}`);

        if (!cards.length) {
          if (pageNum === 1) break;
          if (listTotal != null && listTotal > offset) {
            errors.push(`page ${pageNum}: 0 cards but site reports ~${listTotal} results`);
          }
          break;
        }

        for (const cd of cards) {
          if (!cd.title || !cd.href) continue;
          let url = cd.href.startsWith('http') ? cd.href : `${this.baseUrl}${cd.href}`;
          url = url.split('?')[0];
          if (seen.has(url)) continue;
          seen.add(url);
          jobs.push({
            source: this.name,
            url,
            title: cd.title,
            company: cd.company || undefined,
            location: cd.location || undefined,
            salary: cd.salary || undefined,
            experienceText: cd.experienceText,
            postedAt: parseRelativeAge(cd.postedAtText),
          });
        }

        if (pageNum === 1 && listTotal != null && listTotal <= FOUNDT_PAGE_SIZE) {
          break;
        }

        const delay = jitteredDelay(options.requestDelayMs ?? 2500);
        if (delay) await sleep(delay);
      } catch (err) {
        errors.push(`page ${pageNum}: ${err.message}`);
        break;
      }
    }

    return { jobs, errors };
  }

  async parseJobCard() {
    return {};
  }
}

/** Foundit sidebar label for Hyderabad metro. */
const FOUNDT_HYDERABAD_JOB_CITIES = 'Hyderabad / Secunderabad, Telangana';

export function createFounditScraper(config = {}) {
  const city = String(config.foundit_city || 'India').trim().toLowerCase();
  const jobCitiesOverride = config.foundit_job_cities ? String(config.foundit_job_cities).trim() : '';
  const map = {
    india: { cityPath: '', locations: 'india', jobCities: '' },
    all: { cityPath: '', locations: 'india', jobCities: '' },
    hyderabad: { cityPath: 'hyderabad', jobCities: FOUNDT_HYDERABAD_JOB_CITIES },
    bangalore: { cityPath: 'bengaluru-bangalore', locations: 'Bengaluru', jobCities: '' },
    bengaluru: { cityPath: 'bengaluru-bangalore', locations: 'Bengaluru', jobCities: '' },
    pune: { cityPath: 'pune', locations: 'Pune', jobCities: '' },
    mumbai: { cityPath: 'mumbai', locations: 'Mumbai', jobCities: '' },
    chennai: { cityPath: 'chennai', locations: 'Chennai', jobCities: '' },
    delhi: { cityPath: 'delhi-ncr', locations: 'Delhi NCR', jobCities: '' },
    noida: { cityPath: 'noida', locations: 'Noida', jobCities: '' },
    gurgaon: { cityPath: 'gurugram', locations: 'Gurugram', jobCities: '' },
    gurugram: { cityPath: 'gurugram', locations: 'Gurugram', jobCities: '' },
  };
  const place = { ...(map[city] || map.india) };
  if (jobCitiesOverride) {
    place.jobCities = jobCitiesOverride;
  }

  let experienceRanges = null;
  const override = config.foundit_experience_ranges
    ? String(config.foundit_experience_ranges).trim()
    : '';
  if (override) {
    experienceRanges = override;
  } else {
    const exp = loadIndiaExperienceFilter();
    if (exp.enabled) {
      experienceRanges = founditExperienceRangesFromBand(exp.years, exp.stretchYears);
    }
  }
  const jobFreshness =
    Number(config.foundit_job_freshness) > 0 ? Number(config.foundit_job_freshness) : 1;
  return new FounditScraper({ ...place, experienceRanges, jobFreshness });
}

export const founditScraper = createFounditScraper();