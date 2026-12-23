import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  instahyreJobIdFromUrl,
  workexFromInstahyreJson,
  fetchInstahyreWorkex,
} from '../lib/instahyre-public-job.mjs';

test('instahyreJobIdFromUrl', () => {
  assert.equal(
    instahyreJobIdFromUrl('https://www.instahyre.com/job-509281-engineering-manager-at-highlevel-work-from-home/'),
    '509281',
  );
  assert.equal(instahyreJobIdFromUrl('https://evil.example/job-1-x'), null);
});

test('workexFromInstahyreJson', () => {
  assert.deepEqual(workexFromInstahyreJson({ workex_min: 7, workex_max: 9 }), {
    min: 7,
    max: 9,
    experienceText: '7-9 years',
  });
});

test('fetchInstahyreWorkex live', async (t) => {
  if (process.env.CI) t.skip('network');
  const w = await fetchInstahyreWorkex('509281', { retries: 3 });
  if (!w) {
    t.diagnostic('Instahyre API null (often HTTP 429 after heavy scans); offline logic still covered');
    return;
  }
  assert.equal(w.min, 7);
});