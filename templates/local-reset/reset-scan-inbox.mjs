#!/usr/bin/env node
/**
 * reset-scan-inbox.mjs — Clear discovery inbox + scan history (not the tracker).
 *
 * Resets:
 *   data/pipeline.md          → empty Pending/Processed skeleton
 *   data/scan-history.tsv     → header only (dedup history wiped → URLs can reappear)
 *   data/scan-runs.tsv        → header only (run counters wiped)
 *
 * Does NOT touch (unless you pass an explicit flag):
 *   data/applications.md, reports/, data/follow-ups.md, cv.md, portals.yml, profile
 *
 * Usage (from career-ops root):
 *   node local/reset-scan-inbox.mjs --dry-run
 *   node local/reset-scan-inbox.mjs --yes
 *   node local/reset-scan-inbox.mjs --yes --no-backup
 *   node local/reset-scan-inbox.mjs --yes --pipeline-only
 *   node local/reset-scan-inbox.mjs --yes --history-only
 *   node local/reset-scan-inbox.mjs --yes --runs-only
 *   node local/reset-scan-inbox.mjs --yes --also-portal-health
 *   node local/reset-scan-inbox.mjs --yes --also-liveness-temps
 *   node local/reset-scan-inbox.mjs --yes --liveness-temps-only
 *
 * Pull-safe: lives under gitignored local/ — do not edit upstream scan.mjs for this.
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import {
  SCAN_RUNS_HEADER,
  PORTAL_HEALTH_HEADER,
} from '../../scan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'data');
const BATCH = join(ROOT, 'batch');
const LIVENESS_TEMP_RE = /^liveness[-_].+\.txt$/i;

const PIPELINE_SKELETON = `# Pipeline — Pending URLs

Paste job URLs below as \`- [ ] {url}\` then run \`/career-ops pipeline\`.

## Pending

## Processed
`;

const SCAN_HISTORY_HEADER =
  'url\tfirst_seen\tportal\ttitle\tcompany\tstatus\tlocation\tfingerprint\tposted_at\ttrust_score\ttrust_flags\tnormalized_company\n';

const TARGETS = {
  pipeline: {
    path: join(DATA, 'pipeline.md'),
    label: 'pipeline.md (inbox)',
    contents: PIPELINE_SKELETON,
  },
  history: {
    path: join(DATA, 'scan-history.tsv'),
    label: 'scan-history.tsv (dedup)',
    contents: SCAN_HISTORY_HEADER,
  },
  runs: {
    path: join(DATA, 'scan-runs.tsv'),
    label: 'scan-runs.tsv (run counters)',
    contents: SCAN_RUNS_HEADER,
  },
  portalHealth: {
    path: join(DATA, 'portal-health.tsv'),
    label: 'portal-health.tsv (optional)',
    contents: PORTAL_HEALTH_HEADER,
    optional: true,
  },
};

function parseArgs(argv) {
  const out = {
    dryRun: false,
    yes: false,
    backup: true,
    pipeline: true,
    history: true,
    runs: true,
    portalHealth: false,
    livenessTemps: false,
    livenessTempsOnly: false,
    help: false,
  };
  let only = null;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--yes' || a === '-y') out.yes = true;
    else if (a === '--no-backup') out.backup = false;
    else if (a === '--pipeline-only') only = 'pipeline';
    else if (a === '--history-only') only = 'history';
    else if (a === '--runs-only') only = 'runs';
    else if (a === '--also-portal-health') out.portalHealth = true;
    else if (a === '--also-liveness-temps') out.livenessTemps = true;
    else if (a === '--liveness-temps-only') out.livenessTempsOnly = true;
    else throw new Error(`Unknown flag: ${a} (try --help)`);
  }
  if (out.livenessTempsOnly) {
    out.pipeline = false;
    out.history = false;
    out.runs = false;
    out.portalHealth = false;
    out.livenessTemps = true;
  } else if (only) {
    out.pipeline = only === 'pipeline';
    out.history = only === 'history';
    out.runs = only === 'runs';
    out.portalHealth = false;
  } else {
    // Full inbox reset also clears disposable liveness URL lists by default
    out.livenessTemps = true;
  }
  return out;
}

function listLivenessTemps() {
  if (!existsSync(BATCH)) return [];
  return readdirSync(BATCH)
    .filter((name) => LIVENESS_TEMP_RE.test(name))
    .map((name) => join(BATCH, name))
    .filter((p) => {
      try {
        return statSync(p).isFile();
      } catch {
        return false;
      }
    });
}

function printHelp() {
  console.log(`
reset-scan-inbox.mjs — wipe discovery inbox / scan history (safe for SAP experiment re-runs)

Default targets:
  data/pipeline.md
  data/scan-history.tsv
  data/scan-runs.tsv
  batch/liveness-*.txt   (disposable pipeline liveness URL lists)

NEVER touches: data/applications.md, reports/, follow-ups, cv, profile, portals.yml

Options:
  --dry-run                 Show what would be reset; write nothing
  --yes, -y                 Skip interactive confirmation
  --no-backup               Do not copy files to data/backups/ before wipe
  --pipeline-only           Only reset pipeline.md
  --history-only            Only reset scan-history.tsv
  --runs-only               Only reset scan-runs.tsv
  --also-portal-health      Also reset data/portal-health.tsv
  --also-liveness-temps     Also delete batch/liveness-*.txt (already on for full reset)
  --liveness-temps-only     Only delete batch/liveness-*.txt
  --help                    This help

Standalone (same temps only):
  node local/clean-liveness-temps.mjs --yes

Examples:
  node local/reset-scan-inbox.mjs --dry-run
  node local/reset-scan-inbox.mjs --yes
  node local/reset-scan-inbox.mjs --yes --pipeline-only
  node local/reset-scan-inbox.mjs --yes --liveness-temps-only
`);
}

function lineCount(path) {
  if (!existsSync(path)) return 0;
  const text = readFileSync(path, 'utf8');
  if (!text.trim()) return 0;
  return text.split(/\r?\n/).filter((l) => l.length > 0).length;
}

function selectedTargets(args) {
  const list = [];
  if (args.pipeline) list.push(TARGETS.pipeline);
  if (args.history) list.push(TARGETS.history);
  if (args.runs) list.push(TARGETS.runs);
  if (args.portalHealth) list.push(TARGETS.portalHealth);
  return list;
}

function askYesNo(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      console.error('Non-interactive terminal — pass --yes to confirm.');
      resolve(false);
      return;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(/^\s*y(es)?\s*$/i.test(answer));
    });
  });
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv);
  } catch (err) {
    console.error(err.message);
    printHelp();
    process.exit(1);
  }
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const targets = selectedTargets(args);
  const livenessTemps = args.livenessTemps ? listLivenessTemps() : [];
  console.log('Reset scan inbox / discovery history\n');
  console.log('Will reset:');
  for (const t of targets) {
    const n = lineCount(t.path);
    const exists = existsSync(t.path) ? `${n} line(s)` : 'missing (will create)';
    console.log(`  • ${t.label} — ${exists}`);
  }
  if (args.livenessTemps) {
    if (livenessTemps.length) {
      console.log(`  • batch/liveness-*.txt — ${livenessTemps.length} temp file(s)`);
      for (const f of livenessTemps) console.log(`      - ${basename(f)}`);
    } else {
      console.log('  • batch/liveness-*.txt — none present');
    }
  }
  console.log('\nWill NOT touch: applications.md, reports/, follow-ups, cv, profile, portals.yml');
  if (args.backup && !args.dryRun && targets.length) {
    console.log('Backup: data/backups/scan-inbox-<timestamp>/');
  }
  if (args.dryRun) {
    console.log('\n(dry-run — no writes)');
    process.exit(0);
  }

  if (!args.yes) {
    const ok = await askYesNo('\nType y to confirm wipe: ');
    if (!ok) {
      console.log('Aborted.');
      process.exit(1);
    }
  }

  mkdirSync(DATA, { recursive: true });
  let backupDir = null;
  if (args.backup && targets.length) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupDir = join(DATA, 'backups', `scan-inbox-${stamp}`);
    mkdirSync(backupDir, { recursive: true });
  }

  for (const t of targets) {
    if (backupDir && existsSync(t.path)) {
      const base = t.path.split(/[/\\]/).pop();
      copyFileSync(t.path, join(backupDir, base));
      console.log(`  backed up ${base}`);
    }
    writeFileSync(t.path, t.contents, 'utf8');
    console.log(`  reset ${t.label}`);
  }

  if (args.livenessTemps) {
    for (const f of livenessTemps) {
      unlinkSync(f);
      console.log(`  deleted ${basename(f)}`);
    }
  }

  if (backupDir) console.log(`\nBackup: ${backupDir}`);
  console.log('Done. Next: npm run scan  and/or  node local/india-scan/run.mjs …');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
