#!/usr/bin/env node
/**
 * Levels 65k registry → batched ATS discover → npm run scan (title/location filters).
 *
 *   node batch/levels-ats-scan.mjs
 *   node batch/levels-ats-scan.mjs --discover-limit 200
 *   node batch/levels-ats-scan.mjs --skip-discover
 *   node batch/levels-ats-scan.mjs --discover-only --discover-limit 50
 *   node batch/levels-ats-scan.mjs --hyderabad
 *   node batch/levels-ats-scan.mjs -- …scan.mjs flags…
 *
 * Config: config/levels-ats-scan.yml (optional; see templates/config/levels-ats-scan.example.yml)
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { projectRoot } from '../apply-scope.mjs';
import { loadYaml } from '../lib/yaml-document.mjs';

const CODE_ROOT = projectRoot();
const DATA_ROOT = getCareerOpsRoot();
const SELF = fileURLToPath(import.meta.url);

const DEFAULT_EXTRA = 'seeds/levels-fyi/discovered-tracked-companies.json';

function loadOverlay() {
  const path = join(DATA_ROOT, 'config', 'levels-ats-scan.yml');
  if (!existsSync(path)) return {};
  return loadYaml(readFileSync(path, 'utf8')) || {};
}

function parseArgs(argv) {
  const overlay = loadOverlay();
  const out = {
    discoverLimit:
      Number(overlay.discover_limit_per_run) > 0 || overlay.discover_limit_per_run === 0
        ? Number(overlay.discover_limit_per_run)
        : 35,
    skipDiscover: false,
    discoverOnly: false,
    hyderabad: overlay.hyderabad_only === true,
    extraBoards: typeof overlay.extra_boards === 'string' ? overlay.extra_boards.trim() : DEFAULT_EXTRA,
    scanArgv: [],
    help: false,
  };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      out.scanArgv = args.slice(i + 1);
      break;
    }
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--skip-discover') out.skipDiscover = true;
    else if (a === '--discover-only') out.discoverOnly = true;
    else if (a === '--hyderabad') out.hyderabad = true;
    else if (a === '--discover-limit' && args[i + 1] != null) {
      out.discoverLimit = Math.max(0, parseInt(args[++i], 10) || 0);
    } else if (a === '--extra' && args[i + 1]) out.extraBoards = args[++i];
    else out.scanArgv.push(a);
  }
  if (out.discoverOnly) out.skipDiscover = false;
  return out;
}

function runNode(scriptRel, scriptArgv, extraEnv = {}) {
  const script = join(CODE_ROOT, scriptRel);
  const res = spawnSync(process.execPath, [script, ...scriptArgv], {
    cwd: CODE_ROOT,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function printHelp() {
  console.log(`Usage: node batch/levels-ats-scan.mjs [options] [-- scan.mjs flags]

Probes the Levels.fyi company registry for Greenhouse/Lever/Ashby/… boards, merges
them into ${DEFAULT_EXTRA}, then runs scan.mjs with your portals.yml filters.

Options:
  --discover-limit N   Probe N companies this run (default 25; 0 = skip discover)
  --skip-discover      Only scan already-discovered boards
  --discover-only      Probe registry without running scan.mjs
  --hyderabad          Use hyderabad-companies.tsv instead of full 65k list
  --extra <path>       Sidecar JSON for tracked_companies_extra
  -- …                 Arguments forwarded to scan.mjs

Enable in portals.yml:
  tracked_companies_extra: seeds/levels-fyi/discovered-tracked-companies.json

Or set CAREER_OPS_TRACKED_EXTRA for this run only (this script sets it if unset).
`);
}

const opts = parseArgs(process.argv);
if (opts.help) {
  printHelp();
  process.exit(0);
}

if (!opts.skipDiscover && opts.discoverLimit > 0) {
  console.log('\n━━ Step 1/2: ATS discover (Levels company registry) ━━\n');
  const discoverArgv = ['--resume', '--limit', String(opts.discoverLimit)];
  if (opts.hyderabad) discoverArgv.push('--hyderabad');
  runNode('batch/levels-fyi-discover-batch.mjs', discoverArgv);
} else {
  console.log('\n(skipping ATS discover — use --discover-limit N to probe more of the 65k list)\n');
}

if (opts.discoverOnly) {
  console.log('Discover-only — not running scan.mjs');
  process.exit(0);
}

const extraPath = opts.extraBoards;
const portalsPath = process.env.CAREER_OPS_PORTALS || join(DATA_ROOT, 'portals.yml');
let needsExtraEnv = true;
if (existsSync(portalsPath)) {
  const raw = readFileSync(portalsPath, 'utf8');
  if (/tracked_companies_extra:\s*\S+/.test(raw)) needsExtraEnv = false;
}

const scanEnv = { ...process.env };
if (needsExtraEnv && extraPath) {
  scanEnv.CAREER_OPS_TRACKED_EXTRA = extraPath;
  console.log(`Using CAREER_OPS_TRACKED_EXTRA=${extraPath}`);
}

console.log('\n━━ Step 2/2: scan.mjs (title_filter + location_filter + dedup) ━━\n');
runNode('scan.mjs', opts.scanArgv, scanEnv);