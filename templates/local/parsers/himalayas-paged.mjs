#!/usr/bin/env node
// Himalayas with paging. The upstream provider reads one page (20 jobs) of a ~96,000-job
// catalogue. This reads the newest N pages (default 30 = 600 jobs) a few at a time; the API
// is newest-first and takes `offset`. Same field mapping and host checks as the provider.
//
//   node local/parsers/himalayas-paged.mjs [pages]

import { getJson, toEpochMs, clean, emit, fail } from './_lib.mjs';

const BASE = 'https://himalayas.app/jobs/api';
const PAGE = 20; // the API caps a page at 20 whatever `limit` says
const PAGES = Math.min(Math.max(Number(process.argv[2]) || 30, 1), 60);
const CONCURRENCY = 5;
const TRUSTED = 'himalayas.app';

function trustedUrl(v) {
  const raw = clean(v);
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    return u.protocol === 'https:' && (host === TRUSTED || host.endsWith(`.${TRUSTED}`)) ? u.href : '';
  } catch {
    return '';
  }
}

const locationText = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).join(', ') : '');

async function page(n) {
  const json = await getJson(`${BASE}?limit=${PAGE}&offset=${n * PAGE}`);
  if (!json || !Array.isArray(json.jobs)) throw new Error(`himalayas: unexpected response on page ${n}`);
  return json.jobs;
}

try {
  const first = await page(0); // fail fast (and loudly) if the API changed
  const pages = [first];
  for (let start = 1; start < PAGES; start += CONCURRENCY) {
    const batch = [];
    for (let n = start; n < Math.min(start + CONCURRENCY, PAGES); n++) batch.push(page(n).catch(() => []));
    pages.push(...(await Promise.all(batch)));
  }
  const seen = new Set();
  const jobs = [];
  for (const item of pages.flat()) {
    if (!item || typeof item !== 'object') continue;
    const title = clean(item.title);
    const url = trustedUrl(item.applicationLink) || trustedUrl(item.guid);
    if (!title || !url || seen.has(url)) continue;
    seen.add(url);
    jobs.push({
      title, url, company: clean(item.companyName),
      location: locationText(item.locationRestrictions), postedAt: toEpochMs(item.pubDate),
    });
  }
  emit(jobs);
} catch (err) {
  fail(err);
}
