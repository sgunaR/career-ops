#!/usr/bin/env node
/**
 * Bootstrap gitignored `local/` + missing data scan files after clone.
 *
 *   node templates/local/bootstrap.mjs
 *   npm run bootstrap:local
 *
 * Safe to re-run: overwrites shipped template scripts; keeps india-scan config,
 * company-registry.yml, pipeline scripts, and CV payloads you added yourself.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  copyTemplateTree,
  ensureLocalScaffold,
  installAllStubs,
  localRoot,
} from '../../lib/local-layout.mjs';

const TEMPLATE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TEMPLATE_DIR, '..', '..');
const LOCAL = localRoot(ROOT);

function runNode(scriptRel, label) {
  const script = join(ROOT, scriptRel);
  if (!existsSync(script)) {
    console.warn(`skip ${label}: missing ${scriptRel}`);
    return false;
  }
  console.log(`\n▸ ${label}`);
  const r = spawnSync(process.execPath, [script], { cwd: ROOT, stdio: 'inherit', env: process.env });
  if (r.status !== 0) {
    console.error(`failed: ${label} (exit ${r.status ?? 'null'})`);
    process.exit(r.status ?? 1);
  }
  return true;
}

function copyDir(fromRel, toSubdir, label) {
  const from = join(TEMPLATE_DIR, fromRel);
  const to = join(LOCAL, toSubdir);
  if (!existsSync(from)) {
    console.warn(`skip ${label}: no template ${fromRel}`);
    return;
  }
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    const st = statSync(src);
    if (st.isDirectory()) {
      copyTemplateTree(src, dest);
    } else {
      cpSync(src, dest);
    }
  }
  console.log(`  → local/${toSubdir}/ (${label})`);
}

function writeReadme() {
  const readme = join(LOCAL, 'README.md');
  const body = readFileSync(join(TEMPLATE_DIR, 'README.md'), 'utf-8');
  writeFileSync(readme, body, 'utf-8');
  console.log('  → local/README.md');
}

console.log('career-ops local workspace bootstrap\n');
ensureLocalScaffold(ROOT);

writeReadme();
copyDir('lib', 'lib', 'shared scanner libraries');
copyDir('parsers', 'parsers', 'portal parser extras');
copyDir('scanners', 'scanners', 'scan wrappers + harvest');

runNode('templates/local-reset/bootstrap.mjs', 'Maintenance / reset scripts');
runNode('templates/india-scan/bootstrap.mjs', 'India scan (local/india-scan)');

installAllStubs(LOCAL);
console.log('  → local/*.mjs entry stubs (maintenance + scanners)');

runNode('templates/local/data-scaffold.mjs', 'Data scan inbox scaffold');

console.log('\n✅ local/ ready. Next: node doctor.mjs --json --init-templates');
console.log('   Web: http://127.0.0.1:3000/local → Setup');