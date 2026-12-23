#!/usr/bin/env node
/**
 * One-time tidy for an existing messy local/ root (opt-in).
 * Moves scripts into subdirs and replaces root copies with delegate stubs.
 *
 *   node templates/local/migrate-layout.mjs --dry-run
 *   node templates/local/migrate-layout.mjs --yes
 */
import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureLocalScaffold,
  installAllStubs,
  isLayoutStub,
  localRoot,
} from '../../lib/local-layout.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOCAL = localRoot(ROOT);

const MAINTENANCE = new Set([
  'reset-scan-inbox.mjs',
  'reset-evaluations.mjs',
  'reset-all.mjs',
  'clean-liveness-temps.mjs',
]);

const SCANNERS = new Set([
  'scan-companies.mjs',
  'scan-career.mjs',
  'harvest-companies.mjs',
  'companies.mjs',
]);

const PIPELINE_RE = /^pipeline-/;
const CV_RE = /^(make-cv|build-cv|cv-template|pdf-ats)/;

function parseArgs(argv) {
  const out = { dryRun: false, yes: false, help: false };
  for (const a of argv) {
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--yes' || a === '-y') out.yes = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function planMove(name, destSubdir) {
  const from = join(LOCAL, name);
  const to = join(LOCAL, destSubdir, name);
  if (!existsSync(from)) return null;
  if (isLayoutStub(from)) return null;
  try {
    if (statSync(from).isDirectory()) return null;
  } catch {
    return null;
  }
  if (existsSync(to) && !isLayoutStub(from)) {
    return { from, to, note: 'dest exists — skip move', skip: true };
  }
  return { from, to, skip: false };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage: node templates/local/migrate-layout.mjs [--dry-run] [--yes]`);
    process.exit(0);
  }
  if (!args.dryRun && !args.yes) {
    console.error('Pass --dry-run or --yes');
    process.exit(1);
  }
  if (!existsSync(LOCAL)) {
    console.log('No local/ folder — run templates/local/bootstrap.mjs first');
    process.exit(0);
  }

  ensureLocalScaffold(ROOT);
  const moves = [];

  for (const name of readdirSync(LOCAL)) {
    if (MAINTENANCE.has(name)) {
      const m = planMove(name, 'maintenance');
      if (m) moves.push(m);
      continue;
    }
    if (SCANNERS.has(name)) {
      const m = planMove(name, 'scanners');
      if (m) moves.push(m);
      continue;
    }
    if (PIPELINE_RE.test(name)) {
      const m = planMove(name, 'pipeline');
      if (m) moves.push(m);
      continue;
    }
    if (CV_RE.test(name)) {
      const m = planMove(name, 'cv');
      if (m) moves.push(m);
    }
  }

  const looseDir = 'archive/loose-scripts';
  for (const name of readdirSync(LOCAL)) {
    if (!name.endsWith('.mjs')) continue;
    if (isLayoutStub(join(LOCAL, name))) continue;
    if (MAINTENANCE.has(name) || SCANNERS.has(name) || PIPELINE_RE.test(name) || CV_RE.test(name)) {
      continue;
    }
    const from = join(LOCAL, name);
    const to = join(LOCAL, looseDir, name);
    if (!existsSync(from) || isLayoutStub(from)) continue;
    if (existsSync(to)) {
      moves.push({ from, to, skip: true, note: 'dest exists' });
      continue;
    }
    moves.push({ from, to, skip: false });
  }

  if (!moves.length) {
    console.log('Nothing to migrate (already tidy or only stubs at root).');
    installAllStubs(LOCAL);
    if (!args.dryRun) console.log('Refreshed entry stubs at local/*.mjs');
    return;
  }

  for (const m of moves) {
    if (m.skip) {
      console.log(`skip ${m.from} (${m.note})`);
      continue;
    }
    console.log(`${args.dryRun ? 'would move' : 'move'}: ${m.from} → ${m.to}`);
    if (!args.dryRun) {
      mkdirSync(dirname(m.to), { recursive: true });
      renameSync(m.from, m.to);
    }
  }

  if (!args.dryRun) {
    installAllStubs(LOCAL);
    console.log('Installed delegate stubs at local/*.mjs');
  }
}

main();