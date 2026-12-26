import { BaseScraper } from '../scraper-base.mjs';

class NaukriScraper extends BaseScraper {
  name = 'naukri';
  baseUrl = 'https://www.naukri.com';

  getJobListSelector() {
    return '.srp-jobtuple-wrapper, .jobTuple, article.jobTuple';
  }

  /** @param {{ location?: string, remoteOnly?: boolean }} [opts] */
  constructor(opts = {}) {
    super();
    const loc = String(opts.location || '').trim();
    this.remoteOnly = Boolean(opts.remoteOnly);
    // blank / "India" = all India; a city uses Naukri's own /<role>-jobs-in-<city> page
    this.city = /^(india|all|any)?$/i.test(loc) ? '' : loc.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  buildSearchUrl(keywords, pageNum) {
    const query = keywords.join('-').toLowerCase().replace(/\s+/g, '-');
    const base = `${this.baseUrl}/${query}-jobs${this.city ? `-in-${this.city}` : ''}`;
    // jobAge=1 = Freshness "1 day" on Naukri's own search UI.
    const path = pageNum === 1 ? base : `${base}-${pageNum}`;
    // wfhType=2 = Work mode "Remote".
    return `${path}?jobAge=1${this.remoteOnly ? '&wfhType=2' : ''}`;
  }

  /**
   * Naukri redirects "-in-hyderabad-2" to "-in-hyderabad-secunderabad", losing the page number and
   * showing page 1 again. The number only counts on the address page 1 was redirected to.
   */
  buildNextPageUrl(keywords, pageNum, firstPageUrl) {
    if (!/^https:\/\/www\.naukri\.com\/[^?]*-jobs/.test(firstPageUrl || '')) return this.buildSearchUrl(keywords, pageNum);
    const url = new URL(firstPageUrl);
    url.pathname += `-${pageNum}`;
    return url.toString();
  }

  async isLoggedIn(page) {
    const sels = ['.nI-gNb-drawer__icon', '.user-prof-icon', '.nI-gNb-sb__user', '.view-profile-wrapper', '.nI-gNb-sb__user-name'];
    for (const sel of sels) {
      if (await page.$(sel)) return true;
    }
    return false;
  }

  async parseJobCard(page, index) {
    return page.evaluate((idx) => {
      const cards = document.querySelectorAll('.srp-jobtuple-wrapper, .jobTuple, article.jobTuple');
      const card = cards[idx];
      if (!card) return {};

      const pickText = (selectors) => {
        for (const sel of selectors) {
          const el = card.querySelector(sel);
          const t = el?.textContent?.trim();
          if (t) return t;
        }
        return undefined;
      };
      const pickHref = (selectors) => {
        for (const sel of selectors) {
          const el = card.querySelector(sel);
          if (el?.href) return el.href;
        }
        return undefined;
      };

      return {
        title: pickText(['.title', 'a.title', '.jobTupleHeader a', 'h2 a', '.info .title']),
        company: pickText(['.comp-name', '.companyInfo .subTitle', 'a.subTitle', '.company-name']),
        location: pickText(['.loc-wrap .locWdth', '.loc', '.location', '.ni-job-tuple-icon-srp-location + span']),
        salary: pickText(['.sal-wrap span', '.salary', '.sal']),
        experienceText:
          pickText(['.exp', '.expwdth', '.row3 .exp', '.job-details span.exp', '[class*="exp"]']) ||
          (() => {
            const m = (card.innerText || '').match(/\b\d{1,2}\s*[-–—]?\s*\d{0,2}\s*(?:yrs?|years?)\b/i);
            return m ? m[0] : undefined;
          })(),
        url: pickHref(['a.title', '.title a', 'h2 a', 'a[href*="/job-listings"]', 'a[href*="-jobs-"]']),
        postedAtText: pickText(['.job-post-day']),
      };
    }, index);
  }
}

export function createNaukriScraper(config = {}) {
  return new NaukriScraper({ location: config.naukri_location, remoteOnly: config.naukri_remote_only });
}

export const naukriScraper = createNaukriScraper();
