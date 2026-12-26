import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  instahyreJobIdFromUrl,
  workexFromInstahyreJson,
  enrichInstahyreJobsWithWorkex,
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

test('lookups stop at the first long refusal and report only answered jobs', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response('', { status: 429, headers: { 'retry-after': '2025' } });
  };
  try {
    const jobs = Array.from({ length: 20 }, (_, i) => ({ url: `https://www.instahyre.com/job-${990000 + i}-x/` }));
    const answered = [];
    await enrichInstahyreJobsWithWorkex(jobs, { concurrency: 2, pauseMs: 0, onAnswered: (j) => answered.push(j) });
    assert.equal(answered.length, 0);
    assert.ok(calls <= 2, `${calls} requests after a refusal`);
  } finally {
    globalThis.fetch = realFetch;
  }
});
