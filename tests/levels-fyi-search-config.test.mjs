#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeQueries } from '../lib/levels-fyi-search-config.mjs';

test('dedupeQueries drops substring duplicates', () => {
  const out = dedupeQueries(['full stack engineer', 'full stack', 'devops engineer', 'devops']);
  assert.ok(out.includes('full stack engineer'));
  assert.ok(!out.includes('full stack'));
  assert.ok(out.includes('devops engineer'));
});