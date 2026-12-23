import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  datedOutputRelPath,
  joinDatedOutputAbs,
  walkOutputEntries,
} from '../lib/output-layout.mjs';

test('dated paths nest under YYYY/MM/DD', () => {
  assert.equal(
    datedOutputRelPath('2026-12-23', '024-zep-cv-jane-2026-12-23.pdf'),
    'output/2026/12/23/024-zep-cv-jane-2026-12-23.pdf',
  );
  const root = '/data';
  assert.equal(
    joinDatedOutputAbs(root, '2026-12-23', 'a.pdf'),
    join(root, 'output', '2026', '12', '23', 'a.pdf'),
  );
});

test('walkOutputEntries finds nested PDFs and legacy flat files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'output-layout-'));
  mkdirSync(join(dir, '2026', '12', '23'), { recursive: true });
  writeFileSync(join(dir, 'legacy.pdf'), 'x');
  writeFileSync(join(dir, '2026', '12', '23', 'nested.pdf'), 'x');
  const found = walkOutputEntries(dir, { extensions: /\.pdf$/ }).map((e) => e.rel).sort();
  assert.deepEqual(found, ['2026/12/23/nested.pdf', 'legacy.pdf']);
  rmSync(dir, { recursive: true, force: true });
});