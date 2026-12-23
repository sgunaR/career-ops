#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelsJobToOffer, LEVELS_JOBS_PORTAL } from '../lib/levels-fyi-pipeline.mjs';

test('levelsJobToOffer prefers applyUrl and sets portal', () => {
  const o = levelsJobToOffer({
    jobId: 'abc',
    title: 'DevOps Engineer',
    company: 'Acme',
    locations: ['Hyderabad, India'],
    url: 'https://www.levels.fyi/jobs?jobId=abc',
    applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
  });
  assert.equal(o.url, 'https://boards.greenhouse.io/acme/jobs/1');
  assert.equal(o.source, LEVELS_JOBS_PORTAL);
  assert.match(o.note, /id=abc/);
});