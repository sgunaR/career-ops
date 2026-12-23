#!/usr/bin/env node
// Hacker News "Who is hiring", with two fixes over the upstream provider:
//  1. A posting with no link of its own used the THREAD url as its url, so 34 postings shared
//     one url and de-duplication kept a single one (33 dropped). Each now gets its own
//     comment permalink.
//  2. The location was taken from the third "|" field, which is often "Full-time" or a
//     salary. It now picks the field that actually looks like a location.
// Reuses upstream's comment parser (providers/hackernews.mjs) so the rest stays identical.
//
//   node local/parsers/hackernews-fixed.mjs

import { parseHnComment, resolveLatestThreadId } from '../../providers/hackernews.mjs';
import { getJson, toEpochMs, emit, fail } from './_lib.mjs';

const SEARCH = 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=5';

const NOT_LOCATION = /^(full[- ]?time|part[- ]?time|contract|contractor|intern(ship)?|freelance|permanent|w-?2|1099)\b|[$€£]|\bequity\b|\bsalary\b|\bhiring\b|https?:\/\//i;
const LOOKS_LIKE_LOCATION = /\b(remote|onsite|on-site|hybrid|worldwide|global|anywhere)\b|\b(india|usa|us|uk|eu|europe|emea|apac|canada|germany|france|spain|poland|brazil|australia|singapore)\b|,\s*[A-Z]{2}\b|[A-Z][a-z]+,\s*[A-Z][a-z]+/i;

// "Software Engineer — Remote (US Only)": the restriction lives in the title, not a "|" field.
const REMOTE_IN_TITLE = /\b(?:fully\s+)?remote\b[^|—–(]{0,30}(?:\([^)]*\))?/i;

/** Pick the "|" field that looks like a location; else a "Remote (...)" phrase from the title. */
function pickLocation(title, fallback) {
  const parts = title.split('|').map((p) => p.trim()).slice(1);
  const found = parts.filter((p) => p && !NOT_LOCATION.test(p) && LOOKS_LIKE_LOCATION.test(p));
  if (found.length) return found.join(' / ');
  if (fallback && !NOT_LOCATION.test(fallback)) return fallback;
  return title.match(REMOTE_IN_TITLE)?.[0].trim() ?? '';
}

try {
  const threadId = resolveLatestThreadId(await getJson(SEARCH));
  if (!threadId) throw new Error('hackernews: could not find the "Who is hiring" thread');
  const item = await getJson(`https://hn.algolia.com/api/v1/items/${threadId}`, { timeoutMs: 15000 });
  const children = Array.isArray(item?.children) ? item.children : [];
  const jobs = [];
  for (const child of children) {
    if (!child || child.deleted || child.dead) continue;
    const text = typeof child.text === 'string' ? child.text : '';
    if (!text.trim()) continue;
    // Per-comment permalink as the fallback: the posting's own page on HN.
    const parsed = parseHnComment(text, `https://news.ycombinator.com/item?id=${child.id}`);
    if (!parsed) continue;
    jobs.push({
      title: parsed.title,
      url: parsed.url,
      company: parsed.company || 'Hacker News Who is Hiring',
      location: pickLocation(parsed.title, parsed.location),
      postedAt: toEpochMs(child.created_at),
    });
  }
  emit(jobs);
} catch (err) {
  fail(err);
}
