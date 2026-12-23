#!/usr/bin/env node
/**
 * Push saved Levels.fyi search-jobs JSON (jobs-pages/*.json) into pipeline + scan-history.
 *
 *   node batch/levels-fyi-ingest-pipeline.mjs
 *   node batch/levels-fyi-ingest-pipeline.mjs --glob 'levels-search-*.json'
 *   node batch/levels-fyi-ingest-pipeline.mjs --dry-run
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { ingestLevelsJobsToPipeline } from '../lib/levels-fyi-pipeline.mjs';

const ROOT = getCareerOpsRoot();
const PAGE_DIR = join(ROOT, 'seeds', 'levels-fyi', 'jobs-pages');

function parseArgs(argv) {
  const out = { dryRun: false, glob: null, noFilter: false, help: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--no-filter') out.noFilter = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--glob' && argv[i + 1]) out.glob = argv[++i];
    else throw new Error(`Unknown arg: ${a}`);
  }
  return out;
}

function queryFromLevelsPageName(file) {
  const m = file.match(/^levels-search-(.+)-o\d+\.json$/i);
  if (!m) return null;
  return m[1].replace(/-/g, ' ').trim();
}

function listJsonFiles(globNeedle) {
  let files;
  try {
    files = readdirSync(PAGE_DIR).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  if (!globNeedle) return files;
  if (globNeedle.includes('*')) {
    const rx = new RegExp(`^${globNeedle.replace(/\./g, '\\.').replace(/\*/g, '.*')}$`);
    return files.filter((f) => rx.test(f));
  }
  return files.filter((f) => f.includes(globNeedle));
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('Usage: node batch/levels-fyi-ingest-pipeline.mjs [--dry-run] [--glob levels-search-*.json] [--no-filter]');
    process.exit(0);
  }

  const needle = args.glob || 'levels-search';
  const files = listJsonFiles(needle);
  if (!files.length) {
    console.error(`No JSON under ${PAGE_DIR} matching ${needle}`);
    process.exit(1);
  }

  const jobs = [];
  for (const file of files.sort()) {
    const payload = JSON.parse(readFileSync(join(PAGE_DIR, file), 'utf8'));
    const batch = payload?.jobs;
    const queryFromFile = queryFromLevelsPageName(file);
    if (Array.isArray(batch)) {
      for (const job of batch) {
        jobs.push(
          queryFromFile && !job._searchQuery ? { ...job, _searchQuery: queryFromFile } : job,
        );
      }
    }
  }

  console.log(`Ingest ${jobs.length} job row(s) from ${files.length} file(s) → pipeline + scan-history`);
  const result = await ingestLevelsJobsToPipeline(jobs, {
    dryRun: args.dryRun,
    applyFilters: !args.noFilter,
  });
  if (!args.dryRun) {
    console.log(
      `✅ pipeline +${result.pipeline} · scan-history +${result.historyRows} rows (eligible ${result.added})`,
    );
    console.log('   Open the web Inbox / Pipeline to triage.');
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});