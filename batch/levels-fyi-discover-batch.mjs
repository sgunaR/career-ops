#!/usr/bin/env node
/**
 * Probe seeds/levels-fyi/companies-full.tsv in batches; accumulate scannable ATS
 * boards for npm run scan via portals.yml `tracked_companies_extra`.
 *
 *   node batch/levels-fyi-discover-batch.mjs --limit 100        # next batch
 *   node batch/levels-fyi-discover-batch.mjs --offset 500 --limit 200
 *   node batch/levels-fyi-discover-batch.mjs --resume          # continue state.offset
 *   node batch/levels-fyi-discover-batch.mjs --dry-run --limit 5
 *   node batch/levels-fyi-discover-batch.mjs --hyderabad   # all hyderabad-companies.tsv
 *   node batch/levels-fyi-discover-batch.mjs --from seeds/levels-fyi/hyderabad-open-jobs-employers.tsv
 *
 * Output: seeds/levels-fyi/discovered-tracked-companies.json (or --out)
 * State:  seeds/levels-fyi/discover-batch-state.json (full-list batches only)
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { projectRoot, allowedRoots } from '../apply-scope.mjs';
import {
  runDiscovery,
  dedupeAgainstPortals,
  partitionBlacklisted,
  flagSmallBoards,
} from '../discover-ats.mjs';
import { loadBlacklist } from '../scan.mjs';
import { deepDiscoverCompany } from '../lib/levels-deep-discover.mjs';
import { appendFileSync } from 'node:fs';
import { makeHttpCtx } from '../providers/_http.mjs';
import { loadProviders } from '../providers/_registry.mjs';
import { loadYaml } from '../lib/yaml-document.mjs';

async function parallelEach(items, limit, fn) {
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

const DATA_ROOT = getCareerOpsRoot();

function resolveSeedDir() {
  for (const root of allowedRoots()) {
    const d = join(root, 'seeds', 'levels-fyi');
    if (existsSync(join(d, 'companies-full.tsv'))) return d;
  }
  return join(projectRoot(), 'seeds', 'levels-fyi');
}

const SEED_DIR = resolveSeedDir();
const FULL_TSV = join(SEED_DIR, 'companies-full.tsv');
const OUT_JSON = join(SEED_DIR, 'discovered-tracked-companies.json');
const STATE_JSON = join(SEED_DIR, 'discover-batch-state.json');
const BLACKLIST = process.env.CAREER_OPS_BLACKLIST || join(DATA_ROOT, 'data', 'blacklist.md');
const CODE_ROOT = projectRoot();

function loadDiscoverOverlay() {
  const path = join(DATA_ROOT, 'config', 'levels-ats-scan.yml');
  if (!existsSync(path)) return {};
  return loadYaml(readFileSync(path, 'utf8')) || {};
}

function parseArgs(argv) {
  const overlay = loadDiscoverOverlay();
  const args = argv.slice(2);
  let limit = 100;
  let concurrency =
    Number(process.env.CAREER_OPS_DISCOVER_CONCURRENCY) > 0
      ? Number(process.env.CAREER_OPS_DISCOVER_CONCURRENCY)
      : Number(overlay.discover_concurrency) > 0
        ? Number(overlay.discover_concurrency)
        : 8;
  let offset = null;
  let resume = false;
  let dryRun = false;
  let fromTsv = null;
  let outJson = null;
  let hyderabad = false;
  let shallow = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--limit' && args[i + 1]) limit = Math.max(1, parseInt(args[++i], 10) || 100);
    else if (args[i] === '--offset' && args[i + 1]) offset = Math.max(0, parseInt(args[++i], 10) || 0);
    else if (args[i] === '--from' && args[i + 1]) fromTsv = args[++i];
    else if (args[i] === '--out' && args[i + 1]) outJson = args[++i];
    else if (args[i] === '--hyderabad') hyderabad = true;
    else if (args[i] === '--resume') resume = true;
    else if (args[i] === '--dry-run') dryRun = true;
    else if (args[i] === '--shallow') shallow = true;
    else if (args[i] === '--concurrency' && args[i + 1]) {
      concurrency = Math.max(1, Math.min(16, parseInt(args[++i], 10) || 8));
    }
    else if (args[i] === '--help') {
      console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 18).join('\n'));
      process.exit(0);
    }
  }
  if (hyderabad) {
    fromTsv = join(SEED_DIR, 'hyderabad-companies.tsv');
    outJson = outJson || join(SEED_DIR, 'discovered-hyderabad-tracked-companies.json');
    limit = Number.POSITIVE_INFINITY;
  }
  if (fromTsv && !Number.isFinite(limit)) limit = Number.POSITIVE_INFINITY;
  if (fromTsv && limit === 100 && !resume && offset === null) limit = Number.POSITIVE_INFINITY;
  return { limit, offset, resume, dryRun, fromTsv, outJson, shallow, concurrency };
}

const UNRESOLVED_LOG = join(SEED_DIR, 'discover-unresolved.jsonl');

function readCompaniesFromTsv(file, start, limit) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const companies = [];
  let row = 0;
  for (const line of lines) {
    if (!line.trim() || line.startsWith('slug\t')) continue;
    if (row < start) {
      row += 1;
      continue;
    }
    if (companies.length >= limit) break;
    const [slug, name] = line.split('\t');
    if (!slug) continue;
    companies.push({
      name: (name || slug).trim() || slug,
      slug: slug.trim(),
    });
    row += 1;
  }
  return { companies, nextOffset: row };
}

function loadState() {
  if (!existsSync(STATE_JSON)) {
    return { offset: 0, totalProbed: 0, totalResolved: 0, batches: 0 };
  }
  return JSON.parse(readFileSync(STATE_JSON, 'utf8'));
}

function loadEntries() {
  if (!existsSync(OUT_JSON)) return { builtAt: null, entries: [] };
  const j = JSON.parse(readFileSync(OUT_JSON, 'utf8'));
  return { builtAt: j.builtAt || null, entries: Array.isArray(j.entries) ? j.entries : [] };
}

function readCompaniesSlice(start, limit) {
  const lines = readFileSync(FULL_TSV, 'utf8').split('\n');
  const companies = [];
  let row = 0;
  for (const line of lines) {
    if (!line.trim() || line.startsWith('slug\t')) continue;
    if (row < start) {
      row += 1;
      continue;
    }
    if (companies.length >= limit) break;
    const [slug, name] = line.split('\t');
    if (!slug) continue;
    companies.push({
      name: (name || slug).trim() || slug,
      slug: slug.trim(),
    });
    row += 1;
  }
  return { companies, nextOffset: row, eof: companies.length < limit && row >= lines.filter((l) => l.trim() && !l.startsWith('slug\t')).length };
}

function toPortalEntry(r) {
  const entry = {
    name: r.name,
    careers_url: r.careers_url,
    enabled: true,
    notes: r.discoverMethod
      ? `levels-fyi deep discover (${r.discoverMethod}; ${r.vendor}; ${r.jobCount} jobs)`
      : `levels-fyi batch discover (${r.vendor}; ${r.jobCount} jobs at probe)`,
  };
  if (r.api) entry.api = r.api;
  if (r.provider) entry.provider = r.provider;
  else if (r.vendor === 'workday') entry.provider = 'workday';
  return entry;
}

const { limit, offset: argOffset, resume, dryRun, fromTsv, outJson, shallow, concurrency } =
  parseArgs(process.argv);
const OUT_PATH = outJson ? (outJson.startsWith('/') ? outJson : join(SEED_DIR, outJson)) : OUT_JSON;

if (!fromTsv && !existsSync(FULL_TSV)) {
  console.error(`Missing ${FULL_TSV}. Run: node batch/levels-fyi-fetch-companies-sitemap.mjs`);
  process.exit(1);
}

mkdirSync(SEED_DIR, { recursive: true });
const state = fromTsv ? { offset: 0 } : loadState();
const start = fromTsv ? 0 : (resume ? state.offset : (argOffset ?? state.offset));
const sourceTsv = fromTsv
  ? (existsSync(fromTsv) ? fromTsv : join(SEED_DIR, fromTsv))
  : FULL_TSV;
if (fromTsv && !existsSync(sourceTsv)) {
  console.error(`Missing ${sourceTsv}`);
  process.exit(1);
}
const { companies, nextOffset } = fromTsv
  ? readCompaniesFromTsv(sourceTsv, start, limit)
  : readCompaniesSlice(start, limit);

if (!companies.length) {
  console.log(`No companies at offset ${start}. Done (or increase limit).`);
  process.exit(0);
}

console.log(
  `Probing ${companies.length} companies (offset ${start} → ${nextOffset}, concurrency=${concurrency})…`,
);
if (dryRun) {
  console.log(companies.slice(0, 5).map((c) => c.slug).join(', '), companies.length > 5 ? '…' : '');
  process.exit(0);
}

const blacklist = loadBlacklist(BLACKLIST);
const pre = partitionBlacklisted(companies, blacklist);
const discovered = await runDiscovery(pre.allowed, { includeWorkday: false, concurrency });
flagSmallBoards(discovered.resolved);

const resolvedNames = new Set(discovered.resolved.map((r) => String(r.name).toLowerCase()));
const needDeep = shallow
  ? []
  : pre.allowed.filter((c) => !resolvedNames.has(String(c.name).toLowerCase()));

if (needDeep.length) {
  console.log(`Deep discover (Levels + site harvest + search): ${needDeep.length} companies…`);
  const providers = await loadProviders(join(CODE_ROOT, 'providers'));
  const deepCtx = makeHttpCtx({ timeout: 10_000 });
  let deepHits = 0;
  await parallelEach(needDeep, concurrency, async (company) => {
    const deep = await deepDiscoverCompany(company, {
      ctx: deepCtx,
      providers,
      includeWorkday: true,
    });
    if (deep.resolved) {
      deepHits += 1;
      flagSmallBoards([deep.resolved]);
      discovered.resolved.push(deep.resolved);
      resolvedNames.add(String(company.name).toLowerCase());
      return;
    }
    try {
      appendFileSync(
        UNRESOLVED_LOG,
        `${JSON.stringify({
          at: new Date().toISOString(),
          slug: company.slug,
          name: company.name,
          harvested: deep.harvested?.length ?? 0,
          fetchedPages: deep.fetchedPages?.length ?? 0,
        })}\n`,
      );
    } catch {
      // non-fatal
    }
  });
  console.log(`Deep discover resolved ${deepHits} more board(s).`);
}
function loadEntriesAt(path) {
  if (!existsSync(path)) return [];
  const j = JSON.parse(readFileSync(path, 'utf8'));
  return Array.isArray(j.entries) ? j.entries : [];
}

const mergeTarget = outJson ? OUT_PATH : OUT_JSON;
const replaceMode = Boolean(fromTsv);
const existing = replaceMode ? loadEntriesAt(mergeTarget) : [...loadEntries().entries];
const { fresh } = dedupeAgainstPortals(
  discovered.resolved.map(toPortalEntry),
  replaceMode ? [] : existing,
);
const entries = replaceMode ? fresh : existing.concat(fresh);

writeFileSync(
  mergeTarget,
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      source: sourceTsv.replace(/.*seeds\//, 'seeds/'),
      note: 'Feed scan via portals.yml tracked_companies_extra. Workday boards need hints and are skipped in batch (includeWorkday: false).',
      count: entries.length,
      lastRun: {
        probed: companies.length,
        resolved: discovered.resolved.length,
        unresolved: discovered.unresolved.length,
        blacklisted: pre.blacklisted.length,
      },
      entries,
    },
    null,
    2,
  ),
);

if (!fromTsv) {
  const nextState = {
    offset: nextOffset,
    totalProbed: (state.totalProbed || 0) + companies.length,
    totalResolved: (state.totalResolved || 0) + fresh.length,
    batches: (state.batches || 0) + 1,
    lastBatch: {
      at: new Date().toISOString(),
      probed: companies.length,
      resolved: discovered.resolved.length,
      freshAdded: fresh.length,
      unresolved: discovered.unresolved.length,
      blacklisted: pre.blacklisted.length,
    },
  };
  writeFileSync(STATE_JSON, JSON.stringify(nextState, null, 2));
}

console.log(
  `Batch done: resolved ${discovered.resolved.length}, new boards ${fresh.length}, `
  + `store total ${entries.length}.`
  + (fromTsv ? '' : ` Next offset: ${nextOffset}`),
);
console.log(`Wrote ${mergeTarget}`);
console.log(`Enable scan: portals.yml → tracked_companies_extra: ${mergeTarget.replace(/.*seeds\//, 'seeds/')}`);