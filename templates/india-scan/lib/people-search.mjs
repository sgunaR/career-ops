/**
 * LinkedIn people search via the same persistent Chrome profile as job scraping.
 *
 * Reuses local/india-scan/.browser-data/ (li_at session from --login linkedin).
 * Read-only: never clicks Connect / Send. Caller opens profiles themselves.
 *
 * LinkedIn UI class names drift — extractors try several selectors.
 */

import { getBrowserContext, closeBrowser, sleep, jitteredDelay } from './browser.mjs';

/**
 * @param {string} company
 * @param {string} titleQuery
 * @param {{ secondDegree?: boolean }} [opts]
 */
export function peopleSearchUrl(company, titleQuery, opts = {}) {
  const keywords = [titleQuery, company].filter(Boolean).join(' ').trim();
  const params = new URLSearchParams();
  params.set('keywords', keywords);
  params.set('origin', 'FACETED_SEARCH');
  if (opts.secondDegree !== false) {
    params.set('network', '["S"]');
  }
  return `https://www.linkedin.com/search/results/people/?${params.toString()}`;
}

async function isLoggedIn(page) {
  try {
    return await page.evaluate(() => {
      const cookie = document.cookie || '';
      if (cookie.includes('li_at')) return true;
      return Boolean(
        document.querySelector('.global-nav__me') ||
          document.querySelector('[data-global-nav-link="me"]') ||
          document.querySelector('img.global-nav__me-photo'),
      );
    });
  } catch {
    return false;
  }
}

/**
 * Scrape one people-search results page.
 * @returns {Promise<Array<{ name: string, title: string, companyHint: string, linkedin: string, photoUrl: string, location: string }>>}
 */
async function scrapePeoplePage(page) {
  await sleep(1500);
  // Scroll a bit so lazy cards load.
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) {
      window.scrollBy(0, 700);
      await new Promise((r) => setTimeout(r, 400));
    }
  });

  return page.evaluate(() => {
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const rows = [];
    const seen = new Set();

    const cards = [
      ...document.querySelectorAll('li.reusable-search__result-container'),
      ...document.querySelectorAll('div.entity-result'),
      ...document.querySelectorAll('[data-chameleon-result-urn*="fsd_profile"]'),
      ...document.querySelectorAll('li[class*="result"]'),
    ];

    for (const card of cards) {
      const link =
        card.querySelector('a[href*="/in/"]') ||
        card.querySelector('a.app-aware-link[href*="/in/"]');
      if (!link) continue;
      let href = link.href || link.getAttribute('href') || '';
      const m = href.match(/linkedin\.com\/in\/([^/?#]+)/i);
      if (!m) continue;
      const slug = decodeURIComponent(m[1]).replace(/\/$/, '').toLowerCase();
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);

      const name =
        clean(
          card.querySelector('span.entity-result__title-text a span[aria-hidden="true"]')?.textContent ||
            card.querySelector('.entity-result__title-text')?.textContent ||
            link.getAttribute('aria-label') ||
            link.textContent,
        ).replace(/\s*·\s*2nd.*/, '').replace(/\s*View.*/, '');

      const title = clean(
        card.querySelector('.entity-result__primary-subtitle')?.textContent ||
          card.querySelector('[class*="primary-subtitle"]')?.textContent ||
          '',
      );
      const companyHint = clean(
        card.querySelector('.entity-result__secondary-subtitle')?.textContent ||
          card.querySelector('[class*="secondary-subtitle"]')?.textContent ||
          '',
      );
      const location = clean(
        card.querySelector('.entity-result__simple-insight')?.textContent || '',
      );

      const img =
        card.querySelector('img.presence-entity__image') ||
        card.querySelector('img.entity-result__universal-image') ||
        card.querySelector('img[src*="profile"]') ||
        card.querySelector('img');
      const photoUrl = img?.src && !/data:image|ghost|shrink_/i.test(img.src) ? img.src : '';

      if (!name || /^linkedin member$/i.test(name)) continue;

      rows.push({
        name,
        title,
        companyHint,
        location,
        linkedin: `https://www.linkedin.com/in/${slug}`,
        photoUrl,
      });
    }

    return rows;
  });
}

/**
 * Discover connectable peers using the india-scan LinkedIn Chrome session.
 *
 * @param {{
 *   searches: Array<{ company: string, titleQuery: string, domain?: string }>,
 *   excludeSlugs?: Set<string>|string[],
 *   maxPeople?: number,
 *   headless?: boolean,
 *   requestDelayMs?: number,
 * }} opts
 */
export async function discoverPeopleWithChromeSession(opts = {}) {
  const maxPeople = Number.isFinite(opts.maxPeople) ? opts.maxPeople : 18;
  const exclude = new Set(
    [...(opts.excludeSlugs || [])].map((s) => String(s).toLowerCase()).filter(Boolean),
  );
  const searches = (opts.searches || []).slice(0, 6);
  const headless = opts.headless !== false;
  const fetchedAt = new Date().toISOString();
  const people = [];
  const errors = [];
  const queries = [];

  if (!searches.length) {
    return {
      ok: true,
      source: 'chrome-session',
      provider: 'linkedin-chrome',
      fetchedAt,
      people: [],
      queries,
      errors: [{ error: 'no searches' }],
      loggedIn: null,
    };
  }

  let page;
  let loggedIn = false;
  try {
    const ctx = await getBrowserContext({ headless });
    page = await ctx.newPage();
    page.setDefaultTimeout(45_000);
    page.setDefaultNavigationTimeout(60_000);

    await page.goto('https://www.linkedin.com/feed/', {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await sleep(1200);
    loggedIn = await isLoggedIn(page);
    if (!loggedIn) {
      return {
        ok: false,
        source: 'chrome-session',
        provider: 'linkedin-chrome',
        fetchedAt,
        people: [],
        queries,
        errors: [
          {
            error:
              'LinkedIn session not logged in. Run: node local/india-scan/run.mjs --login linkedin',
          },
        ],
        loggedIn: false,
        needsLogin: true,
      };
    }

    for (const s of searches) {
      if (people.length >= maxPeople) break;
      const url = peopleSearchUrl(s.company, s.titleQuery, { secondDegree: true });
      queries.push({ company: s.company, titleQuery: s.titleQuery, domain: s.domain, url });
      try {
        console.error(`[people-search] ${s.company} · ${s.titleQuery}`);
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        if (res && res.status() === 429) {
          errors.push({ company: s.company, error: 'LinkedIn rate-limited (429)' });
          break;
        }
        // Auth wall / challenge
        const title = await page.title();
        if (/sign in|authwall|challenge|security verification/i.test(title)) {
          errors.push({ company: s.company, error: `auth wall: ${title}` });
          break;
        }

        const rows = await scrapePeoplePage(page);
        console.error(`[people-search] ${rows.length} cards`);
        for (const r of rows) {
          if (people.length >= maxPeople) break;
          const slug = (r.linkedin.match(/\/in\/([^/?#]+)/i) || [])[1]?.toLowerCase();
          if (!slug || exclude.has(slug)) continue;
          if (people.some((p) => p.linkedin.includes(`/in/${slug}`))) continue;
          people.push({
            name: r.name,
            company: s.company || r.companyHint || '',
            title: r.title || `${s.titleQuery} peer`,
            linkedin: r.linkedin,
            photoUrl: r.photoUrl || '',
            location: r.location || '',
            domain: s.domain || 'other',
            domains: s.domain ? [s.domain] : [],
            source: 'chrome-session',
            provider: 'linkedin-chrome',
            fetchedAt,
            why: `Live from your LinkedIn Chrome login · 2nd-degree at ${s.company} · not in Connections — open and connect yourself.`,
            score: s.domain === 'sap' ? 90 : 75,
          });
        }
      } catch (err) {
        errors.push({
          company: s.company,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      const delay = jitteredDelay(opts.requestDelayMs ?? 2000);
      if (delay) await sleep(delay);
    }
  } finally {
    try {
      if (page) await page.close();
    } catch {
      /* ignore */
    }
    await closeBrowser();
  }

  return {
    ok: true,
    source: 'chrome-session',
    provider: 'linkedin-chrome',
    fetchedAt,
    loggedIn,
    note:
      'Used your india-scan LinkedIn Chrome profile (same login as job scraping). Free — no Brave/SerpAPI. Never sends invites.',
    queries,
    errors,
    people,
  };
}
