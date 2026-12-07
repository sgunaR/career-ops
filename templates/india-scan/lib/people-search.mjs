/**
 * LinkedIn people search via the same persistent Chrome profile as job scraping.
 *
 * Reuses local/india-scan/.browser-data/ (li_at session from --login linkedin).
 * Read-only: never clicks Connect / Send. Caller opens profiles themselves.
 *
 * LinkedIn UI class names drift — extractors try several selectors.
 */

import { getBrowserContext, closeBrowser, sleep, jitteredDelay } from './browser.mjs';
import {
  cleanPeerName,
  cleanPeerTitle,
  isGoodReferralPeer,
  peerSortKey,
  titleIndicatesOtherEmployer,
} from '../../../web/src/lib/referral-peer.mjs';

/**
 * @param {string} company
 * @param {string} titleQuery
 * @param {{ secondDegree?: boolean }} [opts]
 */
export function peopleSearchUrl(company, titleQuery, opts = {}) {
  const keywords = [titleQuery, company].filter(Boolean).join(' ').trim();
  const params = new URLSearchParams();
  params.set('keywords', keywords);
  params.set('origin', 'SWITCH_SEARCH_VERTICAL');
  if (opts.secondDegree !== false) {
    params.set('network', '["S"]');
  }
  return `https://www.linkedin.com/search/results/people/?${params.toString()}`;
}

/** Member session probe — guest job cards do NOT imply login (see linkedin.mjs scraper). */
async function probeMemberSession(page) {
  try {
    await page.goto('https://www.linkedin.com/mynetwork/', {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await sleep(2000);
    if (/authwall|checkpoint|\/login/i.test(page.url())) return false;
    return await page.evaluate(() => {
      if (document.querySelector('form.login__form, #username, input[name="session_key"]')) {
        return false;
      }
      return Boolean(
        document.querySelector('[data-test-global-nav-link="mynetwork"]') ||
          document.querySelector('a[href*="/mynetwork/"]') ||
          document.querySelector('.global-nav__me') ||
          document.querySelector('[data-global-nav-link="me"]'),
      );
    });
  } catch {
    return false;
  }
}

function pageLooksLikeAuthWall(url, title) {
  return (
    /authwall|checkpoint|\/login/i.test(url) ||
    /sign in|authwall|security verification/i.test(String(title || ''))
  );
}

/**
 * Scrape one people-search results page.
 * @returns {Promise<Array<{ name: string, title: string, companyHint: string, linkedin: string, photoUrl: string, location: string }>>}
 */
async function scrapePeoplePage(page) {
  try {
    await page.waitForFunction(
      () =>
        document.querySelectorAll('a[href*="/in/"]').length > 0 ||
        (document.body?.innerText || '').includes('No results found'),
      { timeout: 20_000 },
    );
  } catch {
    /* continue with best-effort scrape */
  }
  await sleep(2000);
  // Scroll a bit so lazy cards load.
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i++) {
      window.scrollBy(0, 700);
      await new Promise((r) => setTimeout(r, 450));
    }
  });

  const rows = await page.evaluate(() => {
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

    if (rows.length) return rows;

    const root =
      document.querySelector('main') ||
      document.querySelector('[role="main"]') ||
      document.body;
  const skip = /^(home|jobs|messaging|notifications|view|next|previous|about)$/i;
    for (const a of root.querySelectorAll('a[href*="/in/"]')) {
      const m = (a.href || '').match(/linkedin\.com\/in\/([^/?#]+)/i);
      if (!m) continue;
      const slug = decodeURIComponent(m[1]).replace(/\/$/, '').toLowerCase();
      if (!slug || seen.has(slug)) continue;
      let raw = clean(a.getAttribute('aria-label') || a.innerText || '');
      raw = raw.split('•')[0].split('\n')[0].trim();
      const name = raw.replace(/\s*·\s*(\d+(st|nd|rd)).*/, '').trim();
      if (!name || skip.test(name) || /^linkedin member$/i.test(name)) continue;
      seen.add(slug);
      let title = '';
      let cursor = a.closest('li, div');
      if (cursor) {
        title = clean(cursor.innerText || '')
          .replace(name, '')
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l.length > 3 && !/^view$/i.test(l)) || '';
      }
      rows.push({
        name,
        title,
        companyHint: '',
        location: '',
        linkedin: `https://www.linkedin.com/in/${slug}`,
        photoUrl: '',
      });
    }

    return rows;
  });

  return rows;
}

function goodPeerCount(people, company) {
  const key = String(company || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return people.filter(
    (p) =>
      String(p.company || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim() === key && isGoodReferralPeer(p.name, p.title),
  ).length;
}

async function ingestSearchRows({
  people,
  exclude,
  target,
  rows,
  titleQuery,
  networkTier,
  fetchedAt,
  minPeers,
}) {
  const candidates = [];
  for (const r of rows) {
    const slug = (r.linkedin.match(/\/in\/([^/?#]+)/i) || [])[1]?.toLowerCase();
    if (!slug || exclude.has(slug)) continue;
    if (people.some((p) => p.linkedin.includes(`/in/${slug}`))) continue;
    const name = cleanPeerName(r.name);
    const title = cleanPeerTitle(r.title, name) || titleQuery || 'Engineer';
    const employer = target.company || r.companyHint || '';
    if (titleIndicatesOtherEmployer(title, employer)) continue;
    if (!isGoodReferralPeer(name, title)) continue;
    candidates.push({
      name,
      title,
      company: target.company || r.companyHint || '',
      linkedin: r.linkedin,
      photoUrl: r.photoUrl || '',
      location: r.location || '',
      domain: target.domain || 'other',
      domains: target.domain ? [target.domain] : [],
      source: 'chrome-session',
      provider: 'linkedin-chrome',
      fetchedAt,
      networkTier,
      sortKey: peerSortKey(name, title),
      why:
        networkTier === '2nd'
          ? `2nd-degree craft peer at ${target.company} · mid/senior IC`
          : `Broader search at ${target.company} · prefer 2nd on profile when shown`,
      score: target.domain === 'sap' ? 90 : 75,
    });
  }
  candidates.sort((a, b) => a.sortKey - b.sortKey);
  let added = 0;
  for (const c of candidates) {
    if (goodPeerCount(people, target.company) >= minPeers) break;
    const slug = (c.linkedin.match(/\/in\/([^/?#]+)/i) || [])[1]?.toLowerCase();
    if (!slug || people.some((p) => p.linkedin.includes(`/in/${slug}`))) continue;
    const { sortKey, networkTier: _t, ...rest } = c;
    people.push({ ...rest, notes: networkTier === 'all' ? 'broader-network' : '2nd' });
    exclude.add(slug);
    added++;
  }
  return added;
}

async function runPeopleSearchQuery(page, url) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (res && res.status() === 429) {
    throw new Error('LinkedIn rate-limited (429)');
  }
  const title = await page.title();
  if (pageLooksLikeAuthWall(page.url(), title)) {
    return { authWall: true, title, rows: [] };
  }
  const rows = await scrapePeoplePage(page);
  return { authWall: false, rows };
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
  let companyTargets = opts.companyTargets;
  if (!companyTargets?.length && opts.searches?.length) {
    companyTargets = opts.searches.map((s) => ({
      company: s.company,
      domain: s.domain,
      titleQueries: [s.titleQuery],
      minPeers: opts.minPerCompany ?? 3,
    }));
  }
  companyTargets = (companyTargets || []).slice(0, 24);
  const minPerCompany = Number.isFinite(opts.minPerCompany) ? opts.minPerCompany : 3;
  const headless =
    opts.headless === true || opts.headless === false
      ? opts.headless
      : (process.env.INDIA_SCAN_PEOPLE_HEADLESS || '').trim() === '1';
  const fetchedAt = new Date().toISOString();
  const people = [];
  const errors = [];
  const queries = [];

  if (!companyTargets.length) {
    return {
      ok: true,
      source: 'chrome-session',
      provider: 'linkedin-chrome',
      fetchedAt,
      people: [],
      queries,
      errors: [{ error: 'no companyTargets' }],
      loggedIn: null,
    };
  }

  let page;
  let loggedIn = false;
  let sawAuthWall = false;
  try {
    const ctx = await getBrowserContext({ headless });
    page = await ctx.newPage();
    page.setDefaultTimeout(45_000);
    page.setDefaultNavigationTimeout(60_000);

    loggedIn = await probeMemberSession(page);

    for (const target of companyTargets) {
      const minPeers = target.minPeers ?? minPerCompany;
      if (goodPeerCount(people, target.company) >= minPeers) continue;
      for (const titleQuery of target.titleQueries || []) {
        if (goodPeerCount(people, target.company) >= minPeers) break;
        if (people.length >= maxPeople) break;
        const url = peopleSearchUrl(target.company, titleQuery, { secondDegree: true });
        queries.push({ company: target.company, titleQuery, domain: target.domain, url });
        try {
          console.error(`[people-search] ${target.company} · ${titleQuery}`);
          let first = await runPeopleSearchQuery(page, url);
          if (first.authWall) {
            sawAuthWall = true;
            errors.push({ company: target.company, error: `auth wall: ${first.title}` });
            break;
          }
          let rows = first.rows;
          let networkTier = '2nd';
          let added = await ingestSearchRows({
            people,
            exclude,
            target,
            rows,
            titleQuery,
            networkTier,
            fetchedAt,
            minPeers,
          });
          if (goodPeerCount(people, target.company) < minPeers) {
            const wideUrl = peopleSearchUrl(target.company, titleQuery, { secondDegree: false });
            queries.push({
              company: target.company,
              titleQuery,
              domain: target.domain,
              url: wideUrl,
              fallback: 'all-network',
            });
            console.error(`[people-search] ${target.company} · wider network · ${titleQuery}`);
            const wide = await runPeopleSearchQuery(page, wideUrl);
            if (wide.authWall) {
              sawAuthWall = true;
              errors.push({ company: target.company, error: `auth wall: ${wide.title}` });
              break;
            }
            networkTier = 'all';
            added += await ingestSearchRows({
              people,
              exclude,
              target,
              rows: wide.rows,
              titleQuery,
              networkTier,
              fetchedAt,
              minPeers,
            });
          }
          console.error(
            `[people-search] ${target.company} · ${titleQuery} · +${added} peers (${goodPeerCount(people, target.company)}/${minPeers})`,
          );
        } catch (err) {
          errors.push({
            company: target.company,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        const delay = jitteredDelay(opts.requestDelayMs ?? 2000);
        if (delay) await sleep(delay);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push({
      error: /existing browser session/i.test(msg)
        ? 'Chrome profile in use — quit other india-scan / LinkedIn login Chrome windows, then retry.'
        : msg,
    });
  } finally {
    try {
      if (page) await page.close();
    } catch {
      /* ignore */
    }
    await closeBrowser();
  }

  if (!people.length && errors.length && !sawAuthWall) {
    return {
      ok: false,
      source: 'chrome-session',
      provider: 'linkedin-chrome',
      fetchedAt,
      loggedIn,
      people: [],
      queries,
      errors,
    };
  }

  if (!people.length && (sawAuthWall || !loggedIn)) {
    return {
      ok: false,
      source: 'chrome-session',
      provider: 'linkedin-chrome',
      fetchedAt,
      loggedIn,
      needsLogin: true,
      people: [],
      queries,
      errors: errors.length
        ? errors
        : [
            {
              error:
                'LinkedIn member session not detected. Run: node local/india-scan/run.mjs --login linkedin (use headed Chrome, finish 2FA, press Enter).',
            },
          ],
    };
  }

  return {
    ok: true,
    source: 'chrome-session',
    provider: 'linkedin-chrome',
    fetchedAt,
    loggedIn: loggedIn || people.length > 0,
    note:
      'Used your india-scan LinkedIn Chrome profile (same login as job scraping). Free — no Brave/SerpAPI. Never sends invites.',
    queries,
    errors,
    people,
  };
}
