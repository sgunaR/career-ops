#!/usr/bin/env node
/**
 * Build a Hyderabad-focused company list from:
 *  1) Levels.fyi job board (optional JSON from MCP search-jobs harvest)
 *  2) data/scan-history.tsv rows whose location mentions Hyderabad
 *  3) Slugs in the full directory whose slug/name signals Hyderabad
 *
 * Outputs (git-tracked): seeds/levels-fyi/hyderabad-companies.{json,tsv}
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { buildCompanyCanonicalizer } from '../scan.mjs';
import { parseScanHistoryLine, scanHistoryLineHasColumn } from '../lib/scan-history-columns.mjs';

const ROOT = getCareerOpsRoot();
const FULL_TSV =
  process.env.LEVELS_FYI_FULL_TSV ||
  join(ROOT, 'seeds', 'levels-fyi', 'companies-full.tsv');
const JOBS_JSON = join(ROOT, 'seeds', 'levels-fyi', 'hyderabad-levels-jobs.json');
const OUT_JSON = join(ROOT, 'seeds', 'levels-fyi', 'hyderabad-companies.json');
const OUT_TSV = join(ROOT, 'seeds', 'levels-fyi', 'hyderabad-companies.tsv');
const HISTORY =
  process.env.CAREER_OPS_SCAN_HISTORY || join(ROOT, 'data', 'scan-history.tsv');

const canon = buildCompanyCanonicalizer({});

/** @type {Map<string, { slug: string, name: string, sources: Set<string> }>} */
const out = new Map();

function add(slug, name, source) {
  const s = String(slug || '').trim().toLowerCase();
  if (!s) return;
  const display = String(name || s).trim() || s;
  let row = out.get(s);
  if (!row) {
    row = { slug: s, name: display, sources: new Set() };
    out.set(s, row);
  }
  if (display.length > row.name.length) row.name = display;
  row.sources.add(source);
}

if (!existsSync(FULL_TSV)) {
  console.error(`Missing ${FULL_TSV}. Run: node batch/levels-fyi-fetch-companies-sitemap.mjs`);
  console.error('(copies to seeds/levels-fyi/companies-full.tsv)');
  process.exit(1);
}

/** @type {Map<string, string>} canonical name → slug */
const nameToSlug = new Map();
/** @type {Set<string>} */
const allSlugs = new Set();
for (const line of readFileSync(FULL_TSV, 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('slug\t')) continue;
  const [slug, name] = line.split('\t');
  if (!slug) continue;
  allSlugs.add(slug);
  nameToSlug.set(canon(slug.replace(/-/g, ' ')), slug);
  nameToSlug.set(canon(name || slug), slug);
}

for (const line of readFileSync(FULL_TSV, 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('slug\t')) continue;
  const [slug, name] = line.split('\t');
  if (!slug) continue;
  const blob = `${slug} ${name || ''}`.toLowerCase();
  if (blob.includes('hyderabad') || slug.includes('hyderabad')) {
    add(slug, name, 'levels-directory:hyderabad-token');
  }
}

if (existsSync(JOBS_JSON)) {
  const jobs = JSON.parse(readFileSync(JOBS_JSON, 'utf8'));
  for (const c of jobs.companies || []) {
    add(c.slug, c.name, 'levels-jobs:greater-hyderabad-area');
  }
}

if (existsSync(HISTORY)) {
  const rows = readFileSync(HISTORY, 'utf8').split('\n');
  const hasHeader = /^\s*url\s*\t/i.test(rows[0] ?? '');
  for (let i = hasHeader ? 1 : 0; i < rows.length; i++) {
    if (!scanHistoryLineHasColumn(rows[i], 'location')) continue;
    const row = parseScanHistoryLine(rows[i]);
    const loc = row.location.toLowerCase();
    if (!loc.includes('hyderabad')) continue;
    const company = row.company.trim();
    if (!company) continue;
    const key = canon(company);
    const slug = nameToSlug.get(key);
    if (slug) add(slug, company, 'scan-history:hyderabad');
    else add(company.toLowerCase().replace(/\s+/g, '-'), company, 'scan-history:hyderabad-unmapped');
  }
}

const companies = [...out.values()]
  .map((r) => ({ slug: r.slug, name: r.name, sources: [...r.sources].sort() }))
  .sort((a, b) => a.name.localeCompare(b.name));

mkdirSync(join(ROOT, 'seeds', 'levels-fyi'), { recursive: true });
writeFileSync(
  OUT_JSON,
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      count: companies.length,
      note: 'Employers tied to Hyderabad via Levels directory token, Levels job search harvest, and/or local scan-history. Not every row has a verified office — confirm on the employer careers site.',
      companies,
    },
    null,
    2,
  ),
);
writeFileSync(
  OUT_TSV,
  ['slug\tname\tsources\n', ...companies.map((c) => `${c.slug}\t${c.name}\t${c.sources.join(';')}\n`)].join(''),
);
const OUT_OPEN = join(ROOT, 'seeds', 'levels-fyi', 'hyderabad-open-jobs-employers.tsv');
const withJobs = companies.filter((c) => c.sources.some((s) => s.startsWith('levels-jobs')));
writeFileSync(
  OUT_OPEN,
  ['slug\tname\tsources\n', ...withJobs.map((c) => `${c.slug}\t${c.name}\t${c.sources.join(';')}\n`)].join(''),
);
console.log(`Hyderabad list: ${companies.length} rows → ${OUT_TSV}`);
console.log(`Open-jobs employers: ${withJobs.length} rows → ${OUT_OPEN}`);