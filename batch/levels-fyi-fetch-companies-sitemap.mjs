#!/usr/bin/env node
/**
 * Download every company slug from Levels.fyi's public companies sitemap.
 * (Consumer MCP has no "list all companies" tool; paid data API is separate.)
 *
 * Usage: node batch/levels-fyi-fetch-companies-sitemap.mjs [--dry-run] [--max-shards N]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';

const ROOT = getCareerOpsRoot();
const SEED_DIR = join(ROOT, 'seeds', 'levels-fyi');
const OUT_JSON = join(SEED_DIR, 'companies-full.json');
const OUT_TSV = join(SEED_DIR, 'companies-full.tsv');
const DATA_LEVELS_DIR = join(ROOT, 'data', 'levels-fyi');
const OUT_JSON_DATA = join(DATA_LEVELS_DIR, 'companies-full.json');
const OUT_TSV_DATA = join(DATA_LEVELS_DIR, 'companies-full.tsv');
const INDEX_URL = 'https://www.levels.fyi/sitemaps/companies-sitemap.xml';
const SLUG_RE = /https:\/\/www\.levels\.fyi\/companies\/([^/\s<>"']+)/g;

const dryRun = process.argv.includes('--dry-run');
const maxShardsArg = process.argv.find((a) => a.startsWith('--max-shards='));
const maxShards = maxShardsArg ? Number(maxShardsArg.split('=')[1]) : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'career-ops-levels-sitemap/1.0 (personal job search; public sitemap)' },
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

function extractShardUrls(indexXml) {
  const urls = [];
  const locRe = /<loc>\s*([^<]+)\s*<\/loc>/gi;
  let m;
  while ((m = locRe.exec(indexXml))) {
    const u = m[1].trim();
    if (u.includes('companies-sitemap-') && u.endsWith('.xml')) urls.push(u);
  }
  return urls.sort((a, b) => {
    const na = Number(a.match(/companies-sitemap-(\d+)\.xml/)?.[1] ?? 0);
    const nb = Number(b.match(/companies-sitemap-(\d+)\.xml/)?.[1] ?? 0);
    return na - nb;
  });
}

function slugsFromShard(xml) {
  const slugs = new Set();
  for (const match of xml.matchAll(SLUG_RE)) {
    const slug = match[1].trim();
    if (!slug || slug === 'companies') continue;
    slugs.add(slug);
  }
  return slugs;
}

function slugToDisplayName(slug) {
  return slug
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

const indexXml = await fetchText(INDEX_URL);
let shardUrls = extractShardUrls(indexXml);
if (maxShards != null && Number.isFinite(maxShards)) shardUrls = shardUrls.slice(0, maxShards);

console.log(`Shards to fetch: ${shardUrls.length}`);
if (dryRun) {
  console.log(shardUrls.slice(0, 5).join('\n'), '...');
  process.exit(0);
}

const allSlugs = new Set();
for (let i = 0; i < shardUrls.length; i++) {
  const url = shardUrls[i];
  process.stderr.write(`[${i + 1}/${shardUrls.length}] ${url} ... `);
  const xml = await fetchText(url);
  const n = slugsFromShard(xml);
  for (const s of n) allSlugs.add(s);
  process.stderr.write(`${n.size} slugs (total unique ${allSlugs.size})\n`);
  if (i + 1 < shardUrls.length) await sleep(1100);
}

const companies = [...allSlugs]
  .sort((a, b) => a.localeCompare(b))
  .map((slug) => ({ slug, name: slugToDisplayName(slug) }));

mkdirSync(SEED_DIR, { recursive: true });
mkdirSync(DATA_LEVELS_DIR, { recursive: true });
const payload = JSON.stringify(
  {
    harvestedAt: new Date().toISOString(),
    source: INDEX_URL,
    count: companies.length,
    note: 'Company slugs from Levels.fyi public sitemap. Display names are title-cased slugs, not official names — use get-company MCP for profiles.',
    companies,
  },
  null,
  2,
);
const tsv = ['slug\tname\n', ...companies.map((c) => `${c.slug}\t${c.name}\n`)].join('');
for (const p of [OUT_JSON, OUT_JSON_DATA]) writeFileSync(p, payload);
for (const p of [OUT_TSV, OUT_TSV_DATA]) writeFileSync(p, tsv);
console.log(`Wrote ${companies.length} companies → ${OUT_TSV} (and data/ copy)`);