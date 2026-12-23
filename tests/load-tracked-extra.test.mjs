import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadTrackedCompaniesExtra } from '../lib/load-tracked-extra.mjs';

test('loadTrackedCompaniesExtra reads json entries', () => {
  const dir = join(tmpdir(), `tracked-extra-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'extra.json');
  writeFileSync(file, JSON.stringify({ entries: [{ name: 'Acme', careers_url: 'https://jobs.lever.co/acme' }] }));
  const out = loadTrackedCompaniesExtra(
    { tracked_companies_extra: file },
    { dataRoot: dir, codeRoot: dir },
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'Acme');
  rmSync(dir, { recursive: true, force: true });
});