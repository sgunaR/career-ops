#!/usr/bin/env node
/**
 * Create missing scan inbox files under data/ (never overwrites existing content).
 * Same skeletons as reset-scan-inbox.mjs.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCAN_RUNS_HEADER } from '../../scan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(ROOT, 'data');
const BATCH = join(ROOT, 'batch');

const PIPELINE_SKELETON = `# Pipeline — Pending URLs

Paste job URLs below as \`- [ ] {url}\` then run \`/career-ops pipeline\`.

## Pending

## Processed
`;

const SCAN_HISTORY_HEADER =
  'url\tfirst_seen\tportal\ttitle\tcompany\tstatus\tlocation\tfingerprint\tposted_at\ttrust_score\ttrust_flags\tnormalized_company\n';

const COMPANIES_HEADER =
  'company_key\tdisplay_name\tcompany_kind\tsap_role\tconfidence\tsources\tfirst_seen\tlast_seen\tsample_titles\tnotes\n';

const FILES = [
  { path: join(DATA, 'pipeline.md'), contents: PIPELINE_SKELETON, label: 'data/pipeline.md' },
  { path: join(DATA, 'scan-history.tsv'), contents: SCAN_HISTORY_HEADER, label: 'data/scan-history.tsv' },
  { path: join(DATA, 'scan-runs.tsv'), contents: SCAN_RUNS_HEADER, label: 'data/scan-runs.tsv' },
  { path: join(DATA, 'companies.tsv'), contents: COMPANIES_HEADER, label: 'data/companies.tsv' },
];

function main() {
  mkdirSync(DATA, { recursive: true });
  mkdirSync(join(BATCH, 'tracker-additions'), { recursive: true });
  let created = 0;
  for (const { path, contents, label } of FILES) {
    if (existsSync(path)) {
      console.log(`  skip (exists): ${label}`);
      continue;
    }
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents, { flag: 'wx' });
    console.log(`  created: ${label}`);
    created++;
  }
  if (!created) console.log('  data scaffold: nothing to create');
  return created;
}

main();