#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ATS_MAX_POSTING_AGE_DAYS, resolveAtsPostingAgeDays } from '../lib/ats-recency.mjs';
import { loadLevelsSearchPlan } from '../lib/levels-fyi-search-config.mjs';

test('resolveAtsPostingAgeDays defaults and caps at 10', () => {
  assert.equal(ATS_MAX_POSTING_AGE_DAYS, 10);
  assert.equal(resolveAtsPostingAgeDays(undefined), 10);
  assert.equal(resolveAtsPostingAgeDays(7), 7);
  assert.equal(resolveAtsPostingAgeDays(30), 10);
});

test('loadLevelsSearchPlan always sets postedWithinDays', () => {
  const dir = mkdtempSync(join(tmpdir(), 'levels-plan-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'portals.yml'), 'title_filter:\n  positive:\n    - engineer\n');
  const plan = loadLevelsSearchPlan(dir);
  assert.equal(plan.postedWithinDays, 10);
  writeFileSync(join(dir, 'config', 'levels-fyi-search.yml'), 'posted_within_days: 45\n');
  const capped = loadLevelsSearchPlan(dir);
  assert.equal(capped.postedWithinDays, 10);
});