#!/usr/bin/env node
/**
 * local/scan-career.mjs — pull-safe multi-ATS career-page scan.
 *
 * Why this exists: upstream `scan.mjs` uses providers/_http.mjs with a 10s
 * default timeout. Some career sites (esp. SuccessFactors / Phenom) need longer.
 * This wrapper:
 *   - resolves ANY provider via providers/_registry.mjs (same as scan.mjs)
 *   - uses a longer HTTP timeout (default 30s)
 *   - caps SuccessFactors RMK tile pages (newest-first boards bury India roles)
 *   - reuses scan.mjs filters + writers (pipeline.md / scan-history.tsv)
 *
 * Does NOT edit scan.mjs / providers/* — safe across git pull.
 *
 * Usage:
 *   node local/scan-career.mjs
 *   node local/scan-career.mjs --company SAP
 *   node local/scan-career.mjs --company "Advance Auto Parts" --dry-run
 *   node local/scan-career.mjs --company SAP --max-pages 16 --timeout-ms 45000
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as yaml from 'js-yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function printHelp() {
  console.log(`
local/scan-career.mjs — multi-ATS career-page scan (pull-safe)

Usage:
  node local/scan-career.mjs [--company <name>] [--max-pages N] [--timeout-ms N] [--dry-run]

Resolves the company's provider from portals.yml (Greenhouse, Phenom,
SuccessFactors, Workday, …) — same registry as npm run scan.

Defaults: company=SAP, max-pages=16 (SF tile cap), timeout-ms=30000
`);
}

function parseArgs(argv) {
  const out = {
    help: false,
    dryRun: false,
    company: 'SAP',
    maxPages: 16,
    timeoutMs: 30_000,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--dry-run') out.dryRun = true;
    else if (a === '--company' && argv[i + 1]) out.company = argv[++i];
    else if (a.startsWith('--company=')) out.company = a.slice('--company='.length);
    else if (a === '--max-pages' && argv[i + 1]) out.maxPages = Number(argv[++i]);
    else if (a === '--timeout-ms' && argv[i + 1]) out.timeoutMs = Number(argv[++i]);
    else throw new Error(`Unknown arg: ${a}`);
  }
  if (!Number.isInteger(out.maxPages) || out.maxPages < 1 || out.maxPages > 40) {
    throw new Error('--max-pages must be 1–40');
  }
  if (!Number.isInteger(out.timeoutMs) || out.timeoutMs < 5000) {
    throw new Error('--timeout-ms must be ≥ 5000');
  }
  return out;
}

function loadEntry(companyNeedle) {
  const portalsPath = process.env.CAREER_OPS_PORTALS || join(ROOT, 'portals.yml');
  if (!existsSync(portalsPath)) throw new Error(`Missing ${portalsPath}`);
  const doc = yaml.load(readFileSync(portalsPath, 'utf8')) || {};
  const companies = Array.isArray(doc.tracked_companies) ? doc.tracked_companies : [];
  const needle = companyNeedle.toLowerCase();
  // Explicit --company may target side-lane boards left enabled: false so they
  // don't false-fail verify-portals / npm run scan (e.g. SAP SuccessFactors 10s timeout).
  const matches = companies.filter(
    (c) => c && typeof c.name === 'string' && c.name.toLowerCase().includes(needle),
  );
  const entry = matches.find((c) => c.enabled !== false) || matches[0];
  if (!entry) throw new Error(`No tracked_companies match for "${companyNeedle}"`);
  return { entry, config: doc };
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  const { entry, config } = loadEntry(args.company);
  const scan = await import(pathToFileURL(join(ROOT, 'scan.mjs')).href);
  const http = await import(pathToFileURL(join(ROOT, 'providers/_http.mjs')).href);
  const { loadProviders, resolveProvider } = await import(
    pathToFileURL(join(ROOT, 'providers/_registry.mjs')).href
  );
  const { normalizeCompany } = await import(pathToFileURL(join(ROOT, 'tracker-utils.mjs')).href);

  const providers = await loadProviders(join(ROOT, 'providers'));
  const resolved = resolveProvider(entry, providers);
  if (!resolved?.provider) {
    throw new Error(
      resolved?.error ||
        `No provider matched for ${entry.name}. Set provider: explicitly in portals.yml.`,
    );
  }
  const provider = resolved.provider;

  // Pass max_pages into the entry for providers that honor it (phenom, CSB, …).
  const entryForFetch = { ...entry, max_pages: entry.max_pages ?? args.maxPages };

  let tilePages = 0;
  const ctx = {
    transport: 'http',
    fetchText: async (url, opts = {}) => {
      // SuccessFactors RMK-only soft stop (other providers ignore tile URLs).
      if (provider.id === 'successfactors' && String(url).includes('/tile-search-results/')) {
        tilePages += 1;
        if (tilePages > args.maxPages) return '<!DOCTYPE html>';
      }
      return http.fetchText(url, { ...opts, timeoutMs: args.timeoutMs });
    },
    fetchJson: (url, opts = {}) => http.fetchJson(url, { ...opts, timeoutMs: args.timeoutMs }),
    fetchResponse: (url, opts = {}) => http.fetchResponse(url, { ...opts, timeoutMs: args.timeoutMs }),
  };

  console.log(
    `Career scan: ${entry.name} via ${provider.id} (timeout ${args.timeoutMs}ms, max_pages ${entryForFetch.max_pages})`,
  );
  const t0 = Date.now();
  const rawJobs = await provider.fetch(entryForFetch, ctx);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const extra = provider.id === 'successfactors' ? ` (${tilePages} tile pages)` : '';
  console.log(`Fetched ${rawJobs.length} raw jobs in ${elapsed}s${extra}`);

  const titleOk = scan.buildTitleFilter(config.title_filter);
  const locationOk = scan.buildLocationFilter(config.location_filter);
  const { resolveAtsPostingAgeDays } = await import(
    pathToFileURL(join(ROOT, 'lib/ats-recency.mjs')).href
  );
  const ageOk = scan.buildPostingAgeFilter(resolveAtsPostingAgeDays());
  const blacklist = scan.loadBlacklist();

  const offers = [];
  let removedTitle = 0;
  let removedLoc = 0;
  let removedAge = 0;
  let removedBl = 0;

  for (const job of rawJobs) {
    const title = job.title || '';
    if (!titleOk(title)) {
      removedTitle++;
      continue;
    }
    if (!locationOk(job.location || '', job.url || '', title)) {
      removedLoc++;
      continue;
    }
    if (!ageOk(job.postedAt)) {
      removedAge++;
      continue;
    }
    if (blacklist.size > 0) {
      const bl = blacklist.get(normalizeCompany(job.company || entry.name || ''));
      if (bl) {
        removedBl++;
        continue;
      }
    }
    offers.push({
      url: job.url,
      company: job.company || entry.name,
      title,
      location: typeof job.location === 'string' ? job.location : '',
      postedAt: job.postedAt,
      source: entry.name,
      note: `career:${entry.name.toLowerCase().replace(/\s+/g, '-')}`,
    });
  }

  const { loadInboxDedupState, inboxOfferDuplicateReason, inboxAdmitOffer } = await import(
    pathToFileURL(join(ROOT, 'lib/inbox-offer-dedup.mjs')).href
  );
  const dedup = loadInboxDedupState(scan, config);
  const fresh = [];
  let dupes = 0;
  for (const o of offers) {
    if (inboxOfferDuplicateReason(o, dedup, scan)) {
      dupes++;
      continue;
    }
    inboxAdmitOffer(o, dedup, scan);
    fresh.push(o);
  }

  console.log(`Title filtered:    ${removedTitle}`);
  console.log(`Location filtered: ${removedLoc}`);
  console.log(`Age filtered:      ${removedAge}`);
  console.log(`Blacklist:         ${removedBl}`);
  console.log(`Duplicates:        ${dupes}`);
  console.log(`New offers:        ${fresh.length}`);

  if (args.dryRun) {
    for (const o of fresh.slice(0, 15)) {
      console.log(`  - ${o.title} | ${o.location || '?'} | ${o.url}`);
    }
    if (fresh.length > 15) console.log(`  … +${fresh.length - 15} more`);
    console.log('(dry-run — no files written)');
    return;
  }

  if (fresh.length === 0) {
    console.log('Nothing new to write.');
    return;
  }

  await scan.appendToPipeline(fresh);
  await scan.appendToScanHistory(fresh, new Date().toISOString().slice(0, 10), 'added');
  scan.appendScanRunSummary({
    timestamp: new Date().toISOString(),
    status: 'completed',
    companies: 1,
    boards: 0,
    found: rawJobs.length,
    filteredTitle: removedTitle,
    filteredTier: 0,
    filteredLocation: removedLoc,
    filteredPostingAge: removedAge,
    filteredSalary: 0,
    filteredContent: 0,
    filteredCooldown: 0,
    dupes,
    newAdded: fresh.length,
    errors: 0,
    filteredBlacklist: removedBl,
  });
  console.log(`Wrote ${fresh.length} offers → data/pipeline.md + scan-history.tsv`);
  console.log('→ Open /pipeline or run /career-ops pipeline after shortlisting.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
