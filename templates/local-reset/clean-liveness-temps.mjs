#!/usr/bin/env node
/**
 * local/clean-liveness-temps.mjs — delete disposable liveness URL lists.
 *
 * During `/career-ops pipeline`, agents may write temp files such as:
 *   batch/liveness-pending.txt
 *   batch/liveness-shortlist.txt
 *   batch/liveness-batch1.txt
 *
 * These are one-shot inputs for `node check-liveness.mjs --file …`.
 * They are NOT the pipeline inbox, scan history, reports, or tracker.
 *
 * Usage (from career-ops root):
 *   node local/clean-liveness-temps.mjs --dry-run
 *   node local/clean-liveness-temps.mjs --yes
 *
 * Pull-safe: gitignored under local/.
 */
import { existsSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BATCH = join(ROOT, 'batch');
const PATTERN = /^liveness[-_].+\.txt$/i;

function listTemps() {
  if (!existsSync(BATCH)) return [];
  return readdirSync(BATCH)
    .filter((name) => PATTERN.test(name))
    .map((name) => join(BATCH, name))
    .filter((p) => {
      try {
        return statSync(p).isFile();
      } catch {
        return false;
      }
    });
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

function printHelp() {
  console.log(`
clean-liveness-temps.mjs — delete batch/liveness-*.txt temp URL lists

What they are:
  Throwaway one-URL-per-line files used with:
    node check-liveness.mjs --file batch/liveness-pending.txt
  Created during pipeline liveness sweeps. Safe to delete anytime.

Does NOT touch: data/pipeline.md, scan-history, reports/, applications.md

Options:
  --dry-run   List matches; delete nothing
  --yes, -y   Skip confirmation
  --help      This help

Examples:
  node local/clean-liveness-temps.mjs --dry-run
  node local/clean-liveness-temps.mjs --yes
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }
  const dryRun = args.includes('--dry-run');
  const yes = args.includes('--yes') || args.includes('-y');
  const unknown = args.filter(
    (a) => !['--dry-run', '--yes', '-y', '--help', '-h'].includes(a),
  );
  if (unknown.length) {
    console.error(`Unknown flag: ${unknown[0]} (try --help)`);
    process.exit(1);
  }

  const files = listTemps();
  console.log('Clean liveness temp lists\n');
  if (!files.length) {
    console.log('  (none found under batch/liveness-*.txt)');
    process.exit(0);
  }
  console.log('Will delete:');
  for (const f of files) console.log(`  • ${basename(f)}`);

  if (dryRun) {
    console.log('\n(dry-run — no writes)');
    process.exit(0);
  }
  if (!yes) {
    const ok = await askYesNo('\nType y to confirm delete: ');
    if (!ok) {
      console.log('Aborted.');
      process.exit(1);
    }
  }
  for (const f of files) {
    unlinkSync(f);
    console.log(`  deleted ${basename(f)}`);
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
