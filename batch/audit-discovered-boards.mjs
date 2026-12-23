#!/usr/bin/env node
/**
 * Re-probe discovered-tracked-companies.json entries; drop/fix bad boards.
 *
 *   node batch/audit-discovered-boards.mjs
 *   node batch/audit-discovered-boards.mjs --fix
 *   node batch/audit-discovered-boards.mjs --in seeds/levels-fyi/discovered-tracked-companies.json
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRoot } from '../apply-scope.mjs';
import { makeHttpCtx } from '../providers/_http.mjs';
import { loadProviders, resolveProvider } from '../providers/_registry.mjs';
import { parseWorkdayHint } from '../discover-ats.mjs';
const ROOT = projectRoot();
const DEFAULT_IN = join(ROOT, 'seeds', 'levels-fyi', 'discovered-tracked-companies.json');

function parseArgs(argv) {
  let input = DEFAULT_IN;
  let fix = false;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--fix') fix = true;
    else if (argv[i] === '--in' && argv[i + 1]) input = argv[++i];
  }
  return { input, fix };
}

function canonicalCareersUrl(entry, providerId) {
  const raw = entry.careers_url || '';
  if (providerId === 'bamboohr') {
    try {
      const u = new URL(raw);
      if (!u.pathname || u.pathname === '/') {
        return `https://${u.hostname}/careers`;
      }
    } catch {
      /* keep */
    }
  }
  if (providerId === 'ultipro' || providerId === 'ukg') {
    const m = raw.match(/^(https:\/\/[^?]+?\/JobBoard\/[0-9a-f-]{36})\//i);
    if (m) return `${m[1]}/`;
    if (/OpportunityDetail|opportunityId=/i.test(raw)) return null;
  }
  if (providerId === 'workable') {
    const m = raw.match(/^https:\/\/apply\.workable\.com\/([^/]+)/i);
    if (m) return `https://apply.workable.com/${m[1]}`;
  }
  return raw;
}

async function auditEntry(entry, ctx, providers) {
  const hit = resolveProvider(entry, providers);
  if (!hit?.provider) {
    return { ok: false, reason: 'no provider detects URL', entry };
  }
  const providerId = hit.provider.id;
  let careers_url = canonicalCareersUrl(entry, providerId);
  if (!careers_url) {
    return { ok: false, reason: 'job-detail URL not a board', entry };
  }
  const probe = { ...entry, careers_url };
  if (providerId === 'greenhouse' && !probe.api) {
    const m = careers_url.match(/greenhouse\.io\/([^/]+)/i);
    if (m) probe.api = `https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs`;
  }
  try {
    const jobs = await hit.provider.fetch(probe, { ...ctx, maxPages: 1, timeout: 18_000 });
    const n = Array.isArray(jobs) ? jobs.length : 0;
    if (n === 0) return { ok: false, reason: 'zero jobs on re-probe', entry, careers_url };
    if (providerId === 'bamboohr') {
      const bad = jobs.some((j) => /login|sign in|employee/i.test(String(j.title || '')));
      if (bad) return { ok: false, reason: 'bamboohr login wall', entry, careers_url };
    }
    return { ok: true, jobs: n, careers_url, provider: providerId, entry: probe };
  } catch (err) {
    return { ok: false, reason: err?.message || String(err), entry, careers_url };
  }
}

async function main() {
  const { input, fix } = parseArgs(process.argv);
  if (!existsSync(input)) {
    console.error(`Missing ${input}`);
    process.exit(1);
  }
  const doc = JSON.parse(readFileSync(input, 'utf8'));
  const entries = Array.isArray(doc.entries) ? doc.entries : [];
  const ctx = makeHttpCtx({ timeout: 18_000 });
  const providers = await loadProviders(join(ROOT, 'providers'));

  const kept = [];
  const dropped = [];

  for (const entry of entries) {
    process.stdout.write(`  ${entry.name}… `);
    const r = await auditEntry(entry, ctx, providers);
    if (r.ok) {
      const out = { ...entry, careers_url: r.careers_url };
      if (r.careers_url !== entry.careers_url) {
        out.notes = `${entry.notes || ''} [audit: canonical URL]`.trim();
      }
      kept.push(out);
      console.log(`OK (${r.provider}, ${r.jobs} jobs)`);
    } else {
      dropped.push({ name: entry.name, careers_url: entry.careers_url, reason: r.reason });
      console.log(`DROP — ${r.reason}`);
    }
  }

  console.log(`\nKept ${kept.length} / ${entries.length}. Dropped ${dropped.length}.`);
  if (dropped.length) {
    console.log('\nDropped:');
    for (const d of dropped) console.log(`  - ${d.name}: ${d.reason}`);
  }

  if (fix) {
    writeFileSync(
      input,
      JSON.stringify(
        {
          ...doc,
          builtAt: new Date().toISOString(),
          count: kept.length,
          audit: { at: new Date().toISOString(), dropped: dropped.length, kept: kept.length },
          entries: kept,
        },
        null,
        2,
      ),
    );
    console.log(`\nWrote ${input}`);
  }
}

main();