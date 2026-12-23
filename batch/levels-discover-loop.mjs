#!/usr/bin/env node
/**
 * Run levels-fyi-discover-batch until the 65k offset is exhausted or --max-batches hit.
 * Intended for long unattended runs (hours/days).
 *
 *   node batch/levels-discover-loop.mjs --limit 35 --max-batches 200 --pause-ms 500 --concurrency 10
 *   node batch/levels-discover-loop.mjs --hyderabad --limit 50
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectRoot } from '../apply-scope.mjs';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { loadYaml } from '../lib/yaml-document.mjs';

const ROOT = projectRoot();
const STATE = join(ROOT, 'seeds', 'levels-fyi', 'discover-batch-state.json');
const FULL_TSV = join(ROOT, 'seeds', 'levels-fyi', 'companies-full.tsv');

function totalRows() {
  if (!existsSync(FULL_TSV)) return 0;
  return readFileSync(FULL_TSV, 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('slug\t')).length;
}

function loadOverlay() {
  const path = join(getCareerOpsRoot(), 'config', 'levels-ats-scan.yml');
  if (!existsSync(path)) return {};
  return loadYaml(readFileSync(path, 'utf8')) || {};
}

function parseArgs(argv) {
  const overlay = loadOverlay();
  let limit = Number(overlay.discover_limit_per_run) > 0 ? Number(overlay.discover_limit_per_run) : 35;
  let maxBatches = 500;
  let hyderabad = false;
  let pauseMs =
    overlay.discover_pause_ms != null && Number(overlay.discover_pause_ms) >= 0
      ? Number(overlay.discover_pause_ms)
      : 500;
  let concurrency =
    Number(overlay.discover_concurrency) > 0 ? Number(overlay.discover_concurrency) : 10;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--limit' && argv[i + 1]) limit = Math.max(1, parseInt(argv[++i], 10) || 35);
    else if (a === '--max-batches' && argv[i + 1]) maxBatches = Math.max(1, parseInt(argv[++i], 10) || 1);
    else if (a === '--pause-ms' && argv[i + 1]) pauseMs = Math.max(0, parseInt(argv[++i], 10) || 0);
    else if (a === '--concurrency' && argv[i + 1]) {
      concurrency = Math.max(1, Math.min(16, parseInt(argv[++i], 10) || 10));
    }
    else if (a === '--hyderabad') hyderabad = true;
  }
  return { limit, maxBatches, hyderabad, pauseMs, concurrency };
}

const { limit, maxBatches, hyderabad, pauseMs, concurrency } = parseArgs(process.argv);
const rows = hyderabad ? 0 : totalRows();

async function main() {
  for (let b = 0; b < maxBatches; b++) {
    const offset = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')).offset ?? 0 : 0;
    if (!hyderabad && rows > 0 && offset >= rows) {
      console.log(`Done — offset ${offset} reached ${rows} companies.`);
      break;
    }
    console.log(`\n══ Loop batch ${b + 1}/${maxBatches} (offset ${offset}) ══\n`);
    const args = [
      'batch/levels-fyi-discover-batch.mjs',
      '--resume',
      '--limit',
      String(limit),
      '--concurrency',
      String(concurrency),
    ];
    if (hyderabad) args.push('--hyderabad');
    const res = spawnSync(process.execPath, args, {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, CAREER_OPS_DISCOVER_CONCURRENCY: String(concurrency) },
    });
    if (res.status !== 0) {
      console.error(`Batch failed with code ${res.status}; stopping loop.`);
      process.exit(res.status ?? 1);
    }
    if (pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
  }
}

main();