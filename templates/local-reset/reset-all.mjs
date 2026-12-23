#!/usr/bin/env node
/**
 * reset-all.mjs — Wipe discovery + evaluations + generated CVs in one shot.
 *
 * Runs, in order:
 *   1. local/reset-scan-inbox.mjs   (pipeline + scan-history + scan-runs)
 *   2. local/reset-evaluations.mjs (reports + applications tracker
 *                                   + tracker-additions + output/ by default)
 *
 * Defaults (so "clear everything" actually clears PDFs too):
 *   --also-tracker-additions
 *   --also-output
 *
 * Opt out:
 *   --keep-output              leave output/ PDFs/HTML alone
 *   --keep-tracker-additions   leave batch/tracker-additions alone
 *
 * Extra flags still forwarded:
 *   --also-liveness-temps / --also-portal-health → inbox wipe
 *   --no-backup --dry-run --yes
 *
 * Still does NOT touch: cv.md, profile, portals, modes/_*, jds/,
 * india-scan .browser-data (logins), interview-prep/, follow-ups.
 *
 * Usage (from career-ops root):
 *   node local/reset-all.mjs --dry-run
 *   node local/reset-all.mjs --yes
 *   node local/reset-all.mjs --yes --keep-output
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAINT = dirname(fileURLToPath(import.meta.url));
const ROOT = join(MAINT, '..', '..');
const argv = process.argv.slice(2);

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`Usage: node local/reset-all.mjs [--dry-run] [--yes] [--no-backup]
                [--keep-output] [--keep-tracker-additions]
                [--also-liveness-temps] [--also-portal-health]

By default also clears output/ (PDFs) and batch/tracker-additions/.`);
  process.exit(0);
}

const shared = [];
for (const a of ['--dry-run', '--yes', '-y', '--no-backup']) {
  if (argv.includes(a)) shared.push(a === '-y' ? '--yes' : a);
}

const inboxExtra = [];
if (argv.includes('--also-liveness-temps')) inboxExtra.push('--also-liveness-temps');
if (argv.includes('--also-portal-health')) inboxExtra.push('--also-portal-health');

const evalExtra = [];
if (!argv.includes('--keep-tracker-additions')) evalExtra.push('--also-tracker-additions');
if (!argv.includes('--keep-output')) evalExtra.push('--also-output');
// Explicit flags still work if someone passes them (idempotent)
if (argv.includes('--also-tracker-additions') && !evalExtra.includes('--also-tracker-additions')) {
  evalExtra.push('--also-tracker-additions');
}
if (argv.includes('--also-output') && !evalExtra.includes('--also-output')) {
  evalExtra.push('--also-output');
}

function run(script, extra) {
  const args = [join(MAINT, script), ...shared, ...extra];
  console.log(`\n── node ${script} ${[...shared, ...extra].join(' ')} ──\n`);
  const r = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

run('reset-scan-inbox.mjs', inboxExtra);
run('reset-evaluations.mjs', evalExtra);
console.log('\n✅ reset-all finished (profile / cv.md / portals / jds / board logins untouched).\n');
