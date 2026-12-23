#!/usr/bin/env node
/**
 * Install pull-safe reset/cleanup scripts into gitignored local/maintenance/.
 * Writes delegate stubs at local/*.mjs so web + docs keep stable paths.
 *
 *   node templates/local-reset/bootstrap.mjs
 *
 * Prefer the full workspace installer:
 *   node templates/local/bootstrap.mjs
 */
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installAllStubs, ensureLocalScaffold } from '../../lib/local-layout.mjs';

const TEMPLATE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TEMPLATE_DIR, '..', '..');
const LOCAL = join(ROOT, 'local');
const DEST = join(LOCAL, 'maintenance');

const SCRIPTS = [
  'reset-scan-inbox.mjs',
  'reset-evaluations.mjs',
  'reset-all.mjs',
  'clean-liveness-temps.mjs',
];

ensureLocalScaffold(ROOT);
mkdirSync(DEST, { recursive: true });
let copied = 0;
for (const name of SCRIPTS) {
  const from = join(TEMPLATE_DIR, name);
  if (!existsSync(from)) {
    console.error(`Missing template: ${from}`);
    process.exit(1);
  }
  const to = join(DEST, name);
  cpSync(from, to);
  copied++;
  console.log(`  → local/maintenance/${name}`);
}

for (const name of readdirSync(TEMPLATE_DIR)) {
  if (!name.endsWith('.mjs') || name === 'bootstrap.mjs' || SCRIPTS.includes(name)) continue;
  cpSync(join(TEMPLATE_DIR, name), join(DEST, name));
  copied++;
  console.log(`  → local/maintenance/${name}`);
}

installAllStubs(LOCAL);
console.log(`  → local/{reset,clean}-*.mjs (entry stubs)`);

console.log(`\n${copied} cleanup script(s) in ${DEST}`);
console.log('Try: node local/reset-scan-inbox.mjs --dry-run');
console.log('     node local/reset-all.mjs --dry-run');