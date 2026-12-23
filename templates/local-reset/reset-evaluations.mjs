#!/usr/bin/env node
/**
 * reset-evaluations.mjs — Clear evaluation reports + applications tracker.
 *
 * Use when you want a fresh evaluation slate (e.g. after a pipeline batch)
 * without wiping discovery history. Pair with reset-scan-inbox.mjs for a
 * full rediscovery wipe.
 *
 * Default resets:
 *   reports/{###}-*.md          → delete evaluation reports (+ *-RESERVED.md)
 *   data/applications.md        → empty tracker table skeleton
 *
 * Optional:
 *   batch/tracker-additions/    → clear pending + merged TSVs (--also-tracker-additions)
 *   output/                     → clear generated PDF/HTML artifacts (--also-output)
 *
 * Does NOT touch:
 *   data/pipeline.md, scan-history.tsv, scan-runs.tsv
 *   cv.md, config/profile.yml, portals.yml, modes/_profile.md
 *   interview-prep/, jds/, article-digest.md
 *
 * Usage (from career-ops root):
 *   node local/reset-evaluations.mjs --dry-run
 *   node local/reset-evaluations.mjs --yes
 *   node local/reset-evaluations.mjs --yes --no-backup
 *   node local/reset-evaluations.mjs --yes --reports-only
 *   node local/reset-evaluations.mjs --yes --tracker-only
 *   node local/reset-evaluations.mjs --yes --also-tracker-additions --also-output
 *
 * Pull-safe: lives under gitignored local/ — do not put this in repo-root scan.mjs.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  statSync,
} from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'data');
const REPORTS = join(ROOT, 'reports');
const OUTPUT = join(ROOT, 'output');
const TRACKER_ADDITIONS = join(ROOT, 'batch', 'tracker-additions');
const TRACKER_MERGED = join(TRACKER_ADDITIONS, 'merged');

const APPLICATIONS_SKELETON = `# Applications Tracker

| # | Date | Company | Role | Score | Status | PDF | Report | Notes |
|---|------|---------|------|-------|--------|-----|--------|-------|
`;

/** Evaluation reports: 001-company-2026-08-07.md, plus reservation sentinels. */
const REPORT_FILE_RE = /^(\d{3}|[0-9]+)-.+\.md$/i;
const RESERVED_RE = /^\d{3}-RESERVED\.md$/i;
const KEEP_REPORT_NAMES = new Set(['.gitkeep', 'README.md']);

function parseArgs(argv) {
  const out = {
    dryRun: false,
    yes: false,
    backup: true,
    reports: true,
    tracker: true,
    trackerAdditions: false,
    output: false,
    help: false,
  };
  let only = null;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--yes' || a === '-y') out.yes = true;
    else if (a === '--no-backup') out.backup = false;
    else if (a === '--reports-only') only = 'reports';
    else if (a === '--tracker-only') only = 'tracker';
    else if (a === '--also-tracker-additions') out.trackerAdditions = true;
    else if (a === '--also-output') out.output = true;
    else throw new Error(`Unknown flag: ${a} (try --help)`);
  }
  if (only === 'reports') {
    out.reports = true;
    out.tracker = false;
    out.trackerAdditions = false;
    out.output = false;
  } else if (only === 'tracker') {
    out.reports = false;
    out.tracker = true;
    out.trackerAdditions = false;
    out.output = false;
  }
  return out;
}

function printHelp() {
  console.log(`
reset-evaluations.mjs — wipe evaluation reports + applications tracker

Default targets:
  reports/{###}-*.md          (evaluation reports + RESERVED sentinels)
  data/applications.md        (empty tracker skeleton)

NEVER touches: pipeline.md, scan-history, cv, profile, portals.yml, interview-prep

Options:
  --dry-run                 Show what would be removed; write nothing
  --yes, -y                 Skip interactive confirmation
  --no-backup               Do not copy files to data/backups/ before wipe
  --reports-only            Only delete report .md files
  --tracker-only            Only reset applications.md
  --also-tracker-additions  Also clear batch/tracker-additions/*.tsv (+ merged/)
  --also-output             Also clear generated files under output/ (keep .gitkeep)
  --help                    This help

Examples:
  node local/reset-evaluations.mjs --dry-run
  node local/reset-evaluations.mjs --yes
  node local/reset-evaluations.mjs --yes --also-tracker-additions --also-output

Full fresh start (discovery + evals):
  node local/reset-scan-inbox.mjs --yes
  node local/reset-evaluations.mjs --yes --also-tracker-additions
`);
}

function listReportFiles() {
  if (!existsSync(REPORTS)) return [];
  return readdirSync(REPORTS)
    .filter((name) => {
      if (KEEP_REPORT_NAMES.has(name)) return false;
      if (RESERVED_RE.test(name)) return true;
      return REPORT_FILE_RE.test(name);
    })
    .map((name) => join(REPORTS, name));
}

function listTsvFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.tsv'))
    .map((name) => join(dir, name));
}

function listOutputArtifacts() {
  if (!existsSync(OUTPUT)) return [];
  return readdirSync(OUTPUT)
    .filter((name) => name !== '.gitkeep')
    .map((name) => join(OUTPUT, name))
    .filter((p) => {
      try {
        return statSync(p).isFile();
      } catch {
        return false;
      }
    });
}

function trackerRowCount(path) {
  if (!existsSync(path)) return 0;
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  return lines.filter((l) => /^\|\s*\d+\s*\|/.test(l)).length;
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

function backupFile(backupDir, filePath) {
  if (!existsSync(filePath)) return;
  const base = basename(filePath);
  copyFileSync(filePath, join(backupDir, base));
  console.log(`  backed up ${base}`);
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

  const reportFiles = args.reports ? listReportFiles() : [];
  const trackerPath = join(DATA, 'applications.md');
  const tsvPending = args.trackerAdditions ? listTsvFiles(TRACKER_ADDITIONS) : [];
  const tsvMerged = args.trackerAdditions ? listTsvFiles(TRACKER_MERGED) : [];
  const outputFiles = args.output ? listOutputArtifacts() : [];

  console.log('Reset evaluations (reports + tracker)\n');
  console.log('Will reset:');
  if (args.reports) {
    console.log(`  • reports/ — ${reportFiles.length} evaluation file(s)`);
    for (const f of reportFiles.slice(0, 8)) console.log(`      - ${basename(f)}`);
    if (reportFiles.length > 8) console.log(`      … +${reportFiles.length - 8} more`);
  }
  if (args.tracker) {
    const n = trackerRowCount(trackerPath);
    console.log(`  • applications.md — ${n} tracker row(s) → empty skeleton`);
  }
  if (args.trackerAdditions) {
    console.log(`  • tracker-additions — ${tsvPending.length} pending + ${tsvMerged.length} merged TSV(s)`);
  }
  if (args.output) {
    console.log(`  • output/ — ${outputFiles.length} generated file(s)`);
  }

  console.log('\nWill NOT touch: pipeline.md, scan-history, scan-runs, cv, profile, portals.yml');
  if (args.backup && !args.dryRun) {
    console.log('Backup: data/backups/evaluations-<timestamp>/');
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
  mkdirSync(REPORTS, { recursive: true });

  let backupDir = null;
  if (args.backup) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupDir = join(DATA, 'backups', `evaluations-${stamp}`);
    mkdirSync(backupDir, { recursive: true });
    if (args.reports && reportFiles.length) {
      const reportsBackup = join(backupDir, 'reports');
      mkdirSync(reportsBackup, { recursive: true });
      for (const f of reportFiles) {
        copyFileSync(f, join(reportsBackup, basename(f)));
      }
      console.log(`  backed up ${reportFiles.length} report(s)`);
    }
    if (args.tracker && existsSync(trackerPath)) {
      backupFile(backupDir, trackerPath);
    }
    if (args.trackerAdditions) {
      const addBackup = join(backupDir, 'tracker-additions');
      mkdirSync(addBackup, { recursive: true });
      for (const f of tsvPending) copyFileSync(f, join(addBackup, basename(f)));
      if (tsvMerged.length) {
        const mergedBackup = join(addBackup, 'merged');
        mkdirSync(mergedBackup, { recursive: true });
        for (const f of tsvMerged) copyFileSync(f, join(mergedBackup, basename(f)));
      }
      console.log(`  backed up ${tsvPending.length + tsvMerged.length} TSV(s)`);
    }
  }

  if (args.reports) {
    for (const f of reportFiles) {
      unlinkSync(f);
    }
    console.log(`  deleted ${reportFiles.length} report file(s)`);
    // ensure .gitkeep remains
    const gitkeep = join(REPORTS, '.gitkeep');
    if (!existsSync(gitkeep)) writeFileSync(gitkeep, '', 'utf8');
  }

  if (args.tracker) {
    writeFileSync(trackerPath, APPLICATIONS_SKELETON, 'utf8');
    console.log('  reset applications.md');
  }

  if (args.trackerAdditions) {
    for (const f of [...tsvPending, ...tsvMerged]) {
      unlinkSync(f);
    }
    console.log(`  cleared ${tsvPending.length + tsvMerged.length} tracker-addition TSV(s)`);
  }

  if (args.output) {
    for (const f of outputFiles) {
      unlinkSync(f);
    }
    console.log(`  cleared ${outputFiles.length} output file(s)`);
  }

  if (backupDir) console.log(`\nBackup: ${backupDir}`);
  console.log('Done. Next evaluations start at report #001 again.');
  console.log('Discovery inbox untouched — use reset-scan-inbox.mjs if you also want that wiped.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
