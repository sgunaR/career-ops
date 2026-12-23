#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeLevelsJobsByUrl } from '../lib/levels-fyi-dedupe-jobs.mjs';

test('dedupeLevelsJobsByUrl merges search queries on same apply URL', () => {
  const url = 'https://www.linkedin.com/jobs/view/123';
  const out = dedupeLevelsJobsByUrl([
    {
      title: 'DevOps',
      company: 'Acme',
      applyUrl: url,
      locations: ['Hyderabad'],
      _searchQuery: 'devops engineer',
    },
    {
      title: 'DevOps',
      company: 'Acme',
      applyUrl: url,
      locations: ['Hyderabad'],
      _searchQuery: 'cloud engineer',
    },
  ]);
  assert.equal(out.length, 1);
  assert.match(out[0]._searchQuery, /devops engineer/);
  assert.match(out[0]._searchQuery, /cloud engineer/);
});