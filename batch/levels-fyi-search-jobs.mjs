#!/usr/bin/env node
/**
 * Search open jobs on Levels.fyi via the hosted MCP (same API as Cursor's levels-fyi server).
 * Uses role keywords + location from your config layers:
 *   1) config/levels-fyi-search.yml (optional override)
 *   2) local/india-scan/config.yml keywords + Hyderabad location
 *   3) portals.yml title_filter.positive + profile.yml city
 *
 *   node batch/levels-fyi-search-jobs.mjs
 *   node batch/levels-fyi-search-jobs.mjs --dry-run
 *   node batch/levels-fyi-search-jobs.mjs --query "sap btp consultant" --max-pages 2
 *   node batch/levels-fyi-search-jobs.mjs --no-save-pages
 *   node batch/levels-fyi-search-jobs.mjs --no-pipeline   (seeds only, skip inbox)
 *
 * Writes:
 *   seeds/levels-fyi/jobs-pages/levels-search-*.json  (raw MCP pages, unless --no-save-pages)
 *   seeds/levels-fyi/levels-search-companies.json     (unique employers)
 *   seeds/levels-fyi/levels-search-companies.tsv
 *   data/pipeline.md + data/scan-history.tsv (matches portals.yml filters; web Inbox)
 *
 * Then refresh harvest:
 *   node batch/levels-fyi-harvest-hyderabad-jobs.mjs
 *   node batch/levels-fyi-build-hyderabad.mjs
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { LevelsFyiMcpClient } from '../lib/levels-fyi-mcp-client.mjs';
import { loadLevelsSearchPlan } from '../lib/levels-fyi-search-config.mjs';
import { ingestLevelsJobsToPipeline } from '../lib/levels-fyi-pipeline.mjs';

const ROOT = getCareerOpsRoot();
const SEED_DIR = join(ROOT, 'seeds', 'levels-fyi');
const PAGE_DIR = join(SEED_DIR, 'jobs-pages');
const OUT_JSON = join(SEED_DIR, 'levels-search-companies.json');
const OUT_TSV = join(SEED_DIR, 'levels-search-companies.tsv');

function parseArgs(argv) {
  const out = {
    dryRun: false,
    help: false,
    savePages: true,
    pipeline: true,
    query: null,
    maxPages: null,
    limit: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--no-save-pages') out.savePages = false;
    else if (a === '--no-pipeline') out.pipeline = false;
    else if (a === '--query' && argv[i + 1]) out.query = argv[++i];
    else if (a === '--max-pages' && argv[i + 1]) out.maxPages = Number(argv[++i]);
    else if (a === '--limit' && argv[i + 1]) out.limit = Number(argv[++i]);
    else throw new Error(`Unknown arg: ${a}`);
  }
  return out;
}

function slugifyQuery(q) {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

async function resolveLocationSlug(client, plan) {
  if (plan.locationSlug) return plan.locationSlug;
  const locs = await client.callTool('search-locations', { searchText: plan.locationLabel });
  const list = Array.isArray(locs) ? locs : locs?.locations || locs?.results;
  const rows = Array.isArray(list) ? list : [];
  const metro =
    rows.find((r) => r.type === 'dma' && String(r.slug || '').includes('hyderabad')) ||
    rows.find((r) => r.type === 'dma') ||
    rows[0];
  if (!metro?.slug) {
    throw new Error(
      `Could not resolve Levels location slug for "${plan.locationLabel}". Set location_slug in config/levels-fyi-search.yml`,
    );
  }
  return metro.slug;
}

async function searchQuery(client, query, locationSlug, opts) {
  const jobs = [];
  let offset = 0;
  let pages = 0;
  let total = null;
  while (pages < opts.maxPages) {
    const args = {
      query,
      locationSlug,
      limit: opts.limit,
      sortBy: 'date_published',
    };
    if (offset) args.offset = offset;
    if (opts.postedWithinDays) args.postedWithinDays = opts.postedWithinDays;

    const payload = await client.callTool('search-jobs', args);
    const batch = payload?.jobs || [];
    total = payload?.totalMatchingJobs ?? total;
    const nextOffset = payload?.nextOffset;

    pages++;
    jobs.push(...batch);

    if (opts.savePages && batch.length) {
      mkdirSync(PAGE_DIR, { recursive: true });
      const file = join(
        PAGE_DIR,
        `levels-search-${slugifyQuery(query)}-o${offset}.json`,
      );
      writeFileSync(file, JSON.stringify(payload, null, 2));
      console.log(`  saved ${file}`);
    }

    if (nextOffset == null || nextOffset === offset || !batch.length) break;
    offset = nextOffset;
    await new Promise((r) => setTimeout(r, 350));
  }
  return { jobs, pages, total };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`Usage: node batch/levels-fyi-search-jobs.mjs [--dry-run] [--query <text>] [--max-pages N] [--limit N] [--no-save-pages]`);
    process.exit(0);
  }

  const plan = loadLevelsSearchPlan(ROOT);
  const queries = args.query ? [args.query.trim().toLowerCase()] : plan.queries;
  if (!queries.length) {
    console.error('No search queries found. Add config/levels-fyi-search.yml or india-scan keywords.');
    process.exit(1);
  }

  const limit = args.limit || plan.limit;
  const maxPages = args.maxPages || plan.maxPagesPerQuery;

  console.log('Levels.fyi job search (MCP)');
  console.log(`  keyword sources: ${plan.sources.join(', ') || '(override)'}`);
  console.log(`  location label: ${plan.locationLabel}`);
  console.log(`  queries (${queries.length}): ${queries.slice(0, 5).join(' · ')}${queries.length > 5 ? ' …' : ''}`);
  console.log(`  limit=${limit} maxPagesPerQuery=${maxPages} postedWithinDays=${plan.postedWithinDays}`);

  if (args.dryRun) {
    console.log('\n(dry-run — no MCP calls)');
    process.exit(0);
  }

  const client = new LevelsFyiMcpClient();
  const locationSlug = await resolveLocationSlug(client, plan);
  console.log(`  locationSlug: ${locationSlug}\n`);

  /** @type {Map<string, { slug: string, name: string, jobCount: number }>} */
  const companies = new Map();
  /** @type {object[]} */
  const allJobs = [];
  let totalJobs = 0;

  for (const query of queries) {
    console.log(`━━ ${query} ━━`);
    try {
      const { jobs, pages, total } = await searchQuery(client, query, locationSlug, {
        limit,
        maxPages,
        postedWithinDays: plan.postedWithinDays,
        savePages: args.savePages,
      });
      totalJobs += jobs.length;
      for (const j of jobs) {
        allJobs.push({ ...j, _searchQuery: query });
      }
      console.log(`  ${jobs.length} jobs (${pages} page(s), totalMatching≈${total ?? '?'})`);
      for (const j of jobs) {
        const slug = j.companySlug || j.company?.toLowerCase().replace(/\s+/g, '-');
        if (!slug) continue;
        const name = j.company || slug;
        const prev = companies.get(slug);
        if (prev) prev.jobCount++;
        else companies.set(slug, { slug, name, jobCount: 1 });
      }
    } catch (err) {
      console.error(`  failed: ${err.message || err}`);
    }
    await sleep(400);
  }

  const list = [...companies.values()].sort((a, b) => a.name.localeCompare(b.name));
  mkdirSync(SEED_DIR, { recursive: true });
  writeFileSync(
    OUT_JSON,
    JSON.stringify(
      {
        builtAt: new Date().toISOString(),
        locationSlug,
        locationLabel: plan.locationLabel,
        queryCount: queries.length,
        jobRows: totalJobs,
        companyCount: list.length,
        companies: list,
      },
      null,
      2,
    ),
  );
  const tsv = ['slug\tdisplay_name\tjob_hits\n', ...list.map((c) => `${c.slug}\t${c.name}\t${c.jobCount}\n`)].join('');
  writeFileSync(OUT_TSV, tsv);

  console.log(`\n✅ ${list.length} companies (${totalJobs} job rows) → ${OUT_JSON}`);

  if (args.pipeline && allJobs.length > 0) {
    console.log('\nPipeline + scan-history (tracked roles = portals.yml title_filter · location/age)…');
    const ingest = await ingestLevelsJobsToPipeline(allJobs, {
      dryRun: false,
      locationLabel: plan.locationLabel,
    });
    console.log(
      `   Inbox: +${ingest.pipeline} pending row(s) · history +${ingest.historyRows} (skipped title=${ingest.skipped.title} loc=${ingest.skipped.location} dup=${ingest.skipped.dup})`,
    );
    console.log('   → Web: Inbox / Pipeline to evaluate next.');
  } else if (!args.pipeline) {
    console.log('   (skipped pipeline — re-run ingest: node batch/levels-fyi-ingest-pipeline.mjs)');
  }

  console.log('   Merge into hyderabad harvest: node batch/levels-fyi-harvest-hyderabad-jobs.mjs');
  console.log('   Rebuild Hyderabad list:       node batch/levels-fyi-build-hyderabad.mjs');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});