#!/usr/bin/env node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import {
  loadInboxDedupState,
  inboxOfferDuplicateReason,
  inboxAdmitOffer,
} from '../lib/inbox-offer-dedup.mjs';

test('company+role dedup blocks second URL for same role', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'inbox-dedup-'));
  mkdirSync(join(dir, 'data'), { recursive: true });
  const pipeline = join(dir, 'data', 'pipeline.md');
  writeFileSync(
    pipeline,
    `## Pending
- [ ] https://www.linkedin.com/jobs/view/1 | Acme Corp | Senior DevOps Engineer | Hyderabad
`,
  );
  writeFileSync(join(dir, 'data', 'scan-history.tsv'), 'url\tfirst_seen\tportal\ttitle\tcompany\tstatus\n');
  writeFileSync(join(dir, 'portals.yml'), 'title_filter:\n  positive: []\n');

  const scan = await import(pathToFileURL(join(process.cwd(), 'scan.mjs')).href);
  const config = { title_filter: { positive: [] } };
  const state = loadInboxDedupState(scan, config, {
    pipelinePath: pipeline,
    scanHistoryPath: join(dir, 'data', 'scan-history.tsv'),
    applicationsPath: join(dir, 'data', 'applications.md'),
  });

  const second = {
    url: 'https://www.naukri.com/job-listings-senior-devops-acme-123',
    company: 'Acme Corp',
    title: 'Senior DevOps Engineer',
    location: 'Hyderabad',
  };
  assert.equal(inboxOfferDuplicateReason(second, state, scan), 'role');

  const unrelated = {
    url: 'https://www.naukri.com/other-job',
    company: 'Other Co',
    title: 'Senior DevOps Engineer',
    location: 'Hyderabad',
  };
  assert.equal(inboxOfferDuplicateReason(unrelated, state, scan), null);
  inboxAdmitOffer(unrelated, state, scan);
  assert.equal(inboxOfferDuplicateReason(unrelated, state, scan), 'url');
});