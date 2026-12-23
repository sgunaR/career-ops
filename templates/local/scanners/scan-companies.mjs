#!/usr/bin/env node
/**
 * local/scan-companies.mjs — multi-company wrapper (pull-safe).
 *
 * Upstream `scan.mjs` only accepts a single `--company`. Editing scan.mjs for
 * comma/repeatable flags causes git pull / update-system conflicts.
 * Keep ALL local scan UX here under gitignored `local/`.
 *
 * Usage (from career-ops repo root):
 *   node local/scan-companies.mjs SAP
 *   node local/scan-companies.mjs SAP,Himalayas
 *   node local/scan-companies.mjs --company SAP --company Remotive
 *   node local/scan-companies.mjs SAP --dry-run
 *   node local/scan-companies.mjs SAP --verify
 *
 * Extra flags after company names are forwarded to each `scan.mjs` invocation.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCAN = join(ROOT, 'scan.mjs');

function printHelp() {
  console.log(`
local/scan-companies.mjs — run upstream scan.mjs once per company (pull-safe)

Usage:
  node local/scan-companies.mjs <name>[,name…] [scan flags…]
  node local/scan-companies.mjs --company <name> [--company <name>…] [scan flags…]

Examples:
  node local/scan-companies.mjs SAP
  node local/scan-companies.mjs SAP,Himalayas --dry-run
  node local/scan-companies.mjs --company SAP --company Remotive

Does not modify scan.mjs. Lives under local/ (gitignored).
`);
}

function parseArgs(argv) {
  const companies = [];
  const passthrough = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--company') {
      const raw = argv[++i];
      if (!raw || raw.startsWith('--')) {
        console.error('Error: --company needs a value');
        process.exit(1);
      }
      for (const part of raw.split(',')) {
        const s = part.trim();
        if (s) companies.push(s);
      }
      continue;
    }
    if (a.startsWith('--company=')) {
      for (const part of a.slice('--company='.length).split(',')) {
        const s = part.trim();
        if (s) companies.push(s);
      }
      continue;
    }
    if (a.startsWith('--')) {
      passthrough.push(a);
      // forward --flag=value already in a; for --flag value take next if not a flag
      const next = argv[i + 1];
      if (!a.includes('=') && next && !next.startsWith('--')) {
        passthrough.push(next);
        i++;
      }
      continue;
    }
    // bare token: company list (comma-separated) or single name
    for (const part of a.split(',')) {
      const s = part.trim();
      if (s) companies.push(s);
    }
  }
  return { help: false, companies, passthrough };
}

function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    printHelp();
    process.exit(0);
  }
  if (!parsed.companies.length) {
    printHelp();
    console.error('Error: pass at least one company name.');
    process.exit(1);
  }

  console.log(`scan-companies: ${parsed.companies.length} run(s) → ${parsed.companies.join(', ')}`);
  if (parsed.passthrough.length) {
    console.log(`  forwarding: ${parsed.passthrough.join(' ')}`);
  }

  let failed = 0;
  for (const name of parsed.companies) {
    console.log(`\n━━ ${name} ━━`);
    const r = spawnSync(
      process.execPath,
      [SCAN, '--company', name, ...parsed.passthrough],
      { cwd: ROOT, stdio: 'inherit', env: process.env },
    );
    if (r.status !== 0) {
      failed++;
      console.error(`scan-companies: ${name} exited ${r.status ?? 'null'}`);
    }
  }

  if (failed) {
    console.error(`\nscan-companies: ${failed}/${parsed.companies.length} failed`);
    process.exit(1);
  }
  console.log(`\nscan-companies: done (${parsed.companies.length})`);
}

main();
