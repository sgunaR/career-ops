#!/usr/bin/env node
/**
 * Levels inbox ingest must use the same title gate as npm run scan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { loadYaml } from '../lib/yaml-document.mjs';
import { titleMatchesTrackedRoles } from '../lib/levels-fyi-pipeline.mjs';

const ROOT = getCareerOpsRoot();

test('tracked roles gate matches scan.mjs title_filter', async () => {
  const scan = await import(pathToFileURL(join(ROOT, 'scan.mjs')).href);
  const config = loadYaml(readFileSync(join(ROOT, 'portals.yml'), 'utf8')) || {};
  const titleFn = scan.buildTitleFilter(config.title_filter);

  assert.equal(titleMatchesTrackedRoles({ title: 'Senior DevOps Engineer' }, scan, config), titleFn('Senior DevOps Engineer'));
  assert.equal(
    titleMatchesTrackedRoles({ title: 'Application Support Senior Officer' }, scan, config),
    titleFn('Application Support Senior Officer'),
  );
  assert.equal(titleFn('Application Support Senior Officer'), false);
});