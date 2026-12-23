#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installAllStubs, isLayoutStub, writeDelegateStub } from '../lib/local-layout.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('local bootstrap template exists', () => {
  assert.ok(existsSync(join(ROOT, 'templates/local/bootstrap.mjs')));
  assert.ok(existsSync(join(ROOT, 'templates/local/scanners/scan-companies.mjs')));
});

test('delegate stubs mark and delegate path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'co-local-'));
  try {
    writeDelegateStub(dir, 'maintenance', 'reset-all.mjs');
    const stub = join(dir, 'reset-all.mjs');
    assert.ok(isLayoutStub(stub));
    installAllStubs(dir);
    assert.ok(isLayoutStub(join(dir, 'scan-companies.mjs')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});