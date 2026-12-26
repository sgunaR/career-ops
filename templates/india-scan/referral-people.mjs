#!/usr/bin/env node
/**
 * Read LinkedIn people-search pages with the india-scan Chrome profile.
 *
 *   echo '{"searches":[{"id":"role","keywords":"Software Engineer Acme"}]}' | node local/india-scan/referral-people.mjs
 *
 * Prints one JSON line: { ok, needsLogin?, error?, cards: [{ search, linkedin, text }] }.
 * Read-only: it opens search pages, and never a profile, Connect or Message.
 * It stops at the first sign-in, verification or rate-limit page.
 */
import { existsSync } from 'node:fs';
import { getBrowserContext, closeBrowser, sleep, jitteredDelay } from './lib/browser.mjs';
import { BROWSER_DATA_DIR } from './lib/paths.mjs';

const MAX_SEARCHES = 3;
const INDIA_GEO = '["102713980"]';
const BLOCKED = /authwall|checkpoint|\/login|\/uas\//i;

function searchUrl(keywords) {
  const q = new URLSearchParams({ keywords, geoUrn: INDIA_GEO, origin: 'FACETED_SEARCH' });
  return `https://www.linkedin.com/search/results/people/?${q}`;
}

/** The largest block around each profile link that holds no other profile. */
function readCards() {
  const slugOf = (a) => (a.href.match(/\/in\/([^/?#]+)/) || [])[1];
  const slugsIn = (el) => new Set([...el.querySelectorAll('a[href*="/in/"]')].map(slugOf).filter(Boolean));
  const root = document.querySelector('main') || document.body;
  const seen = new Set();
  const out = [];
  for (const a of root.querySelectorAll('a[href*="/in/"]')) {
    const slug = slugOf(a);
    if (!slug || seen.has(slug)) continue;
    let el = a;
    while (el.parentElement && el.parentElement !== root && slugsIn(el.parentElement).size === 1) el = el.parentElement;
    seen.add(slug);
    out.push({ linkedin: `https://www.linkedin.com/in/${slug}`, text: String(el.innerText || '').slice(0, 1200) });
  }
  return out;
}

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const searches = (JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}').searches || []).slice(0, MAX_SEARCHES);
  if (!searches.length) return { ok: false, error: 'no searches', cards: [] };
  if (!existsSync(BROWSER_DATA_DIR)) return { ok: false, needsLogin: true, error: 'No LinkedIn login in the scan browser', cards: [] };

  const cards = [];
  let page;
  try {
    page = await (await getBrowserContext({ headless: false })).newPage();
    for (const [i, s] of searches.entries()) {
      if (i) await sleep(jitteredDelay(4000));
      const res = await page.goto(searchUrl(s.keywords), { waitUntil: 'domcontentloaded', timeout: 45_000 });
      if (res?.status() === 429) return { ok: false, error: 'LinkedIn is limiting searches. Try again tomorrow.', cards };
      await page.waitForSelector('a[href*="/in/"]', { timeout: 15_000 }).catch(() => {});
      if (BLOCKED.test(page.url())) {
        return { ok: false, needsLogin: true, error: 'LinkedIn asked the scan browser to sign in or verify', cards };
      }
      for (let y = 0; y < 5; y++) {
        await page.mouse.wheel(0, 700);
        await sleep(500);
      }
      for (const card of await page.evaluate(readCards)) cards.push({ search: s.id, ...card });
    }
    return { ok: true, cards };
  } finally {
    await page?.close().catch(() => {});
    await closeBrowser();
  }
}

main()
  .catch((err) => {
    const msg = err?.message || String(err);
    return {
      ok: false,
      cards: [],
      error: /existing browser session|ProcessSingleton|profile.*in use/i.test(msg)
        ? 'The scan browser is already open. Close it or wait for the scan to finish, then try again.'
        : msg.split('\n')[0],
    };
  })
  .then((out) => {
    console.log(JSON.stringify(out));
    process.exit(out.ok ? 0 : 2);
  });
