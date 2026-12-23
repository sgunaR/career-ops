#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

test('levels-ats-scan --help exits 0', () => {
  const res = spawnSync(process.execPath, ['batch/levels-ats-scan.mjs', '--help'], {
    cwd: join(import.meta.dirname, '..'),
    encoding: 'utf8',
  });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /discovered-tracked-companies/);
});