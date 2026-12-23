#!/usr/bin/env node
/**
 * Merge Levels.fyi MCP harvest JSON fragments into one registry file.
 *
 * Fragments: data/levels-fyi/harvest/*.json (each { companies: [{ name, slug, source }] })
 * Output:    data/levels-fyi/companies-partial.json + companies-partial.tsv
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';

const root = getCareerOpsRoot();
const levelsDir = join(root, 'data', 'levels-fyi');
const fragDir = join(levelsDir, 'harvest');
const outJson = join(levelsDir, 'companies-partial.json');
const outTsv = join(levelsDir, 'companies-partial.tsv');

/** @type {Map<string, { name: string, slug: string, sources: Set<string> }>} */
const bySlug = new Map();

function add(c, source) {
  const slug = String(c.slug || '').trim();
  const name = String(c.name || slug).trim();
  if (!slug) return;
  let row = bySlug.get(slug);
  if (!row) {
    row = { name, slug, sources: new Set() };
    bySlug.set(slug, row);
  }
  if (name.length > row.name.length) row.name = name;
  row.sources.add(source);
}

const slugList = join(fragDir, 'search-companies-slugs.txt');
if (existsSync(slugList)) {
  for (const line of readFileSync(slugList, 'utf8').split('\n')) {
    const slug = line.trim();
    if (slug && !slug.startsWith('#')) add({ slug, name: slug }, 'search-companies:a-z');
  }
}

if (existsSync(fragDir)) {
  for (const f of readdirSync(fragDir).filter((x) => x.endsWith('.json'))) {
    const j = JSON.parse(readFileSync(join(fragDir, f), 'utf8'));
    const source = j.source || f;
    for (const c of j.companies || []) add(c, source);
    for (const slug of j.companySlugs || []) add({ slug, name: slug }, source);
  }
}

const companies = [...bySlug.values()]
  .map((r) => ({ name: r.name, slug: r.slug, sources: [...r.sources].sort() }))
  .sort((a, b) => a.name.localeCompare(b.name));

mkdirSync(dirname(outJson), { recursive: true });
writeFileSync(
  outJson,
  JSON.stringify(
    {
      harvestedAt: new Date().toISOString(),
      count: companies.length,
      note: 'Merged from Levels.fyi MCP (capped tools: groups, search-top-companies, search-companies). Not the full 5k+ Levels database.',
      companies,
    },
    null,
    2,
  ),
);

const tsv = ['slug\tname\tsources\n', ...companies.map((c) => `${c.slug}\t${c.name}\t${c.sources.join(';')}\n`)].join('');
writeFileSync(outTsv, tsv);

console.log(`Wrote ${companies.length} companies → ${outJson}`);