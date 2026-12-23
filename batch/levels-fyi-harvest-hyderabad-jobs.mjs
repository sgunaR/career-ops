#!/usr/bin/env node
/**
 * Merge Levels.fyi search-jobs pages into seeds/levels-fyi/hyderabad-levels-jobs.json
 *
 * The MCP has no bulk export; append pages from Cursor/MCP runs as JSON files:
 *   seeds/levels-fyi/jobs-pages/page-*.json  (raw search-jobs responses)
 *
 * Then: node batch/levels-fyi-harvest-hyderabad-jobs.mjs
 *       node batch/levels-fyi-build-hyderabad.mjs
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';

const ROOT = getCareerOpsRoot();
const PAGE_DIR = join(ROOT, 'seeds', 'levels-fyi', 'jobs-pages');
const OUT = join(ROOT, 'seeds', 'levels-fyi', 'hyderabad-levels-jobs.json');

/** @type {Map<string, { slug: string, name: string }>} */
const companies = new Map();

function ingest(obj) {
  for (const j of obj.jobs || []) {
    const slug = j.companySlug;
    const name = j.company;
    if (slug) companies.set(slug, { slug, name: name || slug });
  }
}

if (existsSync(PAGE_DIR)) {
  for (const f of readdirSync(PAGE_DIR).filter((x) => x.endsWith('.json'))) {
    ingest(JSON.parse(readFileSync(join(PAGE_DIR, f), 'utf8')));
  }
}

mkdirSync(join(ROOT, 'seeds', 'levels-fyi'), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      locationSlug: 'greater-hyderabad-area',
      count: companies.size,
      companies: [...companies.values()].sort((a, b) => a.name.localeCompare(b.name)),
    },
    null,
    2,
  ),
);
console.log(`Merged ${companies.size} companies → ${OUT}`);