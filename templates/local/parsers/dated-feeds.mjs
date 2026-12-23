#!/usr/bin/env node
// RemoteOK, Remotive and Working Nomads: same feeds and field mapping as the upstream
// providers, plus the posting date they drop. Without a date the 45-day freshness filter
// cannot apply (28% of RemoteOK's feed is older than 45 days and used to pass).
//
//   node local/parsers/dated-feeds.mjs remoteok|remotive|workingnomads

import { getJson, toEpochMs, clean, emit, fail } from './_lib.mjs';

const SOURCES = {
  remoteok: {
    url: 'https://remoteok.com/api',
    rows: (d) => (Array.isArray(d) ? d.filter((j) => j && typeof j.position === 'string') : []),
    map: (j, name) => ({
      title: clean(j.position), url: clean(j.url), company: clean(j.company) || name,
      location: clean(j.location), postedAt: toEpochMs(j.epoch ?? j.date),
    }),
  },
  remotive: {
    url: 'https://remotive.com/api/remote-jobs',
    rows: (d) => (Array.isArray(d?.jobs) ? d.jobs : []),
    map: (j, name) => ({
      title: clean(j.title), url: clean(j.url), company: clean(j.company_name) || name,
      location: clean(j.candidate_required_location), postedAt: toEpochMs(j.publication_date),
    }),
  },
  workingnomads: {
    url: 'https://www.workingnomads.com/api/exposed_jobs/',
    rows: (d) => (Array.isArray(d) ? d : []),
    map: (j, name) => ({
      title: clean(j.title), url: clean(j.url), company: clean(j.company_name) || name,
      location: clean(j.location), postedAt: toEpochMs(j.pub_date),
    }),
  },
};

const key = process.argv[2];
const src = SOURCES[key];
if (!src) fail(`usage: dated-feeds.mjs ${Object.keys(SOURCES).join('|')}`);

try {
  const data = await getJson(src.url);
  const rows = src.rows(data);
  if (rows.length === 0) throw new Error(`${key}: unexpected or empty API response`);
  const jobs = rows
    .map((j) => src.map(j, key))
    .filter((j) => j.title && /^https?:\/\//i.test(j.url));
  emit(jobs);
} catch (err) {
  fail(err);
}
