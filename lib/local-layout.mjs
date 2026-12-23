/**
 * Gitignored `local/` workspace layout — stubs, subdirs, and bootstrap helpers.
 * System layer; user scripts under local/ are never auto-edited except via migrate/bootstrap.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const STUB_MARKER = '@generated local-layout-stub';

/** Subdirectories created on bootstrap (pull-safe tooling lives here). */
export const LOCAL_SUBDIRS = [
  'maintenance',
  'scanners',
  'lib',
  'parsers',
  'pipeline',
  'cv',
  'logs',
  'archive',
  'web-mirror',
  'india-scan',
];

/** Root-level stub → subdirectory script (web/CLI entrypoints stay stable). */
export const LOCAL_STUBS = {
  maintenance: [
    'reset-scan-inbox.mjs',
    'reset-evaluations.mjs',
    'reset-all.mjs',
    'clean-liveness-temps.mjs',
  ],
  scanners: ['scan-companies.mjs', 'scan-career.mjs', 'harvest-companies.mjs', 'companies.mjs'],
};

export function localRoot(projectRoot) {
  return join(projectRoot, 'local');
}

export function isLayoutStub(filePath) {
  try {
    const head = readFileSync(filePath, 'utf-8').slice(0, 400);
    return head.includes(STUB_MARKER);
  } catch {
    return false;
  }
}

/**
 * @param {string} localDir - absolute path to `local/`
 * @param {'maintenance' | 'scanners'} subdir
 * @param {string} scriptName
 */
export function writeDelegateStub(localDir, subdir, scriptName) {
  const stubPath = join(localDir, scriptName);
  const body = `#!/usr/bin/env node
// ${STUB_MARKER}
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const localDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(localDir, '..');
const target = join(localDir, '${subdir}', '${scriptName}');
const r = spawnSync(process.execPath, [target, ...process.argv.slice(2)], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: process.env,
});
process.exit(r.status ?? 1);
`;
  writeFileSync(stubPath, body, 'utf-8');
}

export function ensureLocalScaffold(projectRoot) {
  const dir = localRoot(projectRoot);
  mkdirSync(dir, { recursive: true });
  for (const name of LOCAL_SUBDIRS) {
    mkdirSync(join(dir, name), { recursive: true });
  }
  return dir;
}

/**
 * Copy a template tree into local/ (overwrites files in dest; skips bootstrap.mjs).
 * @param {string} fromDir
 * @param {string} toDir
 */
const SKIP_TEMPLATE_NAMES = new Set(['bootstrap.mjs', 'migrate-layout.mjs', 'data-scaffold.mjs']);

export function copyTemplateTree(fromDir, toDir) {
  mkdirSync(toDir, { recursive: true });
  for (const name of readdirSync(fromDir)) {
    if (SKIP_TEMPLATE_NAMES.has(name)) continue;
    const from = join(fromDir, name);
    const to = join(toDir, name);
    const st = statSync(from);
    if (st.isDirectory()) {
      copyTemplateTree(from, to);
    } else {
      cpSync(from, to);
    }
  }
}

export function installAllStubs(localDir) {
  for (const [subdir, scripts] of Object.entries(LOCAL_STUBS)) {
    for (const script of scripts) {
      writeDelegateStub(localDir, subdir, script);
    }
  }
}

/**
 * Run `node templates/local/bootstrap.mjs` from project root.
 * @param {string} projectRoot
 * @returns {{ ok: boolean, status: number | null }}
 */
/**
 * @param {string} projectRoot
 * @param {{ silent?: boolean }} [opts] — `silent` avoids stdout noise (e.g. doctor --json).
 */
export function runLocalBootstrap(projectRoot, opts = {}) {
  const script = join(projectRoot, 'templates', 'local', 'bootstrap.mjs');
  if (!existsSync(script)) return { ok: false, status: null };
  const r = spawnSync(process.execPath, [script], {
    cwd: projectRoot,
    stdio: opts.silent ? 'ignore' : 'inherit',
    env: process.env,
  });
  return { ok: r.status === 0, status: r.status ?? null };
}