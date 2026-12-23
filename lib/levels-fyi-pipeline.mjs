/**
 * Map Levels.fyi MCP search-jobs rows into scan.mjs offers and append to
 * data/pipeline.md + data/scan-history.tsv (web Inbox / Pipeline).
 */
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { loadYaml } from './yaml-document.mjs';
import { loadLevelsSearchPlan } from './levels-fyi-search-config.mjs';
import { resolveAtsPostingAgeDays } from './ats-recency.mjs';
import { dedupeLevelsJobsByUrl } from './levels-fyi-dedupe-jobs.mjs';
import {
  inboxAdmitOffer,
  inboxOfferDuplicateReason,
  loadInboxDedupState,
} from './inbox-offer-dedup.mjs';

export const LEVELS_JOBS_PORTAL = 'levels-fyi-jobs';

/** @param {import('node:fs').PathLike} root */
function portalsPath(root) {
  return process.env.CAREER_OPS_PORTALS || join(root, 'portals.yml');
}

/**
 * @param {object} job — one MCP search-jobs row
 * @param {{ query?: string, locationLabel?: string }} meta
 * @returns {object | null}
 */
export function levelsJobToOffer(job, meta = {}) {
  const apply =
    typeof job?.applyUrl === 'string' && /^https?:\/\//i.test(job.applyUrl.trim())
      ? job.applyUrl.trim()
      : '';
  const levels =
    typeof job?.url === 'string' && /^https?:\/\//i.test(job.url.trim()) ? job.url.trim() : '';
  const url = apply || levels;
  if (!url) return null;

  const title = String(job.title || '').trim();
  const company = String(job.company || job.companySlug || '').trim();
  if (!title || !company) return null;

  const locs = Array.isArray(job.locations) ? job.locations.filter(Boolean) : [];
  const location = locs.join('; ') || meta.locationLabel || '';

  let postedAt;
  if (job.postedAt) {
    const ms = Date.parse(String(job.postedAt));
    if (Number.isFinite(ms)) postedAt = ms;
  }

  const noteParts = [LEVELS_JOBS_PORTAL];
  if (job.jobId) noteParts.push(`id=${job.jobId}`);
  if (meta.query) noteParts.push(`q=${meta.query}`);
  if (apply && levels && apply !== levels) noteParts.push(`levels=${levels}`);

  const arrangement = job.workArrangement;
  let workplaceType;
  if (typeof arrangement === 'string' && arrangement.trim()) {
    const a = arrangement.toLowerCase();
    if (a.includes('remote')) workplaceType = 'remote';
    else if (a.includes('hybrid')) workplaceType = 'hybrid';
    else if (a.includes('onsite') || a.includes('on-site')) workplaceType = 'onsite';
  }

  return {
    url,
    title,
    company,
    location,
    source: LEVELS_JOBS_PORTAL,
    note: noteParts.join(':'),
    postedAt,
    workplaceType,
  };
}

async function loadScanModule(root) {
  const href = pathToFileURL(join(root, 'scan.mjs')).href;
  return import(href);
}

function loadPortalsConfig(root) {
  const path = portalsPath(root);
  if (!existsSync(path)) return {};
  return loadYaml(readFileSync(path, 'utf8')) || {};
}

/**
 * Same role gate as npm run scan: portals.yml title_filter (positive + negative).
 * @param {{ title?: string }} offer
 * @param {object} scan — scan.mjs module
 * @param {object} config — parsed portals.yml
 */
export function titleMatchesTrackedRoles(offer, scan, config) {
  const titleFn = scan.buildTitleFilter(config.title_filter);
  return titleFn(offer.title || '');
}

function titlePassesForLevels(offer, job, { titleGate, scan, config }) {
  if (titleGate === 'none') return true;
  if (titleGate === 'tracked-roles') {
    return titleMatchesTrackedRoles(offer, scan, config);
  }
  // trust-levels-search (opt-in): Levels MCP query match only — not the job title.
  if (titleGate === 'trust-levels-search' && job._searchQuery) return true;
  const plan = loadLevelsSearchPlan(getCareerOpsRoot());
  if (titleGate === 'trust-levels-search' && plan.queries.length) {
    const qFn = scan.buildTitleFilter({ positive: plan.queries, negative: config.title_filter?.negative });
    return qFn(offer.title || '');
  }
  return titleMatchesTrackedRoles(offer, scan, config);
}

/**
 * @param {object[]} jobs — raw MCP jobs
 * @param {{
 *   dryRun?: boolean;
 *   applyFilters?: boolean;
 *   titleGate?: 'tracked-roles' | 'trust-levels-search' | 'none';
 *   recordSkipsInHistory?: boolean;
 *   dedupeUrls?: boolean;
 *   query?: string;
 *   locationLabel?: string;
 *   root?: string;
 * }} options
 */
export async function ingestLevelsJobsToPipeline(jobs, options = {}) {
  const root = options.root || getCareerOpsRoot();
  const dryRun = options.dryRun === true;
  const applyFilters = options.applyFilters !== false;
  const plan = loadLevelsSearchPlan(root);
  const titleGate = options.titleGate || plan.pipeline?.titleGate || 'tracked-roles';
  const recordSkipsInHistory = options.recordSkipsInHistory ?? plan.pipeline?.recordSkipsInHistory ?? false;
  const dedupeUrls = options.dedupeUrls !== false;

  let rows = jobs;
  if (dedupeUrls) rows = dedupeLevelsJobsByUrl(jobs);

  const scan = await loadScanModule(root);
  const config = loadPortalsConfig(root);

  const locationFn = scan.buildLocationFilter(config.location_filter);
  const maxAgeDays = resolveAtsPostingAgeDays(
    options.maxPostingAgeDays ?? plan.postedWithinDays,
  );
  const ageFn = scan.buildPostingAgeFilter(maxAgeDays);

  const dedup = loadInboxDedupState(scan, config);

  const buckets = {
    added: /** @type {object[]} */ ([]),
    title: [],
    location: [],
    age: [],
    dup: [],
  };

  for (const job of rows) {
    const offer = levelsJobToOffer(job, {
      ...options,
      query: job._searchQuery || options.query,
    });
    if (!offer) continue;

    if (applyFilters && !titlePassesForLevels(offer, job, { titleGate, scan, config })) {
      buckets.title.push(offer);
      continue;
    }
    if (
      applyFilters &&
      !locationFn(offer.location || '', offer.url || '', offer.title || '')
    ) {
      buckets.location.push(offer);
      continue;
    }
    if (applyFilters && ageFn && !ageFn(offer.postedAt)) {
      buckets.age.push(offer);
      continue;
    }

    const dup = inboxOfferDuplicateReason(offer, dedup, scan);
    if (dup) {
      buckets.dup.push(offer);
      continue;
    }
    inboxAdmitOffer(offer, dedup, scan);
    buckets.added.push(offer);
  }

  const skipped = {
    title: buckets.title.length,
    location: buckets.location.length,
    age: buckets.age.length,
    dup: buckets.dup.length,
  };

  if (dryRun) {
    for (const o of buckets.added.slice(0, 20)) {
      console.log(`  + inbox  ${o.company} | ${o.title} | ${o.url}`);
    }
    if (buckets.added.length > 20) {
      console.log(`  … +${buckets.added.length - 20} more for pipeline`);
    }
    console.log(
      `  (dry-run) would add ${buckets.added.length} to pipeline; skipped title=${skipped.title} loc=${skipped.location} age=${skipped.age} dup=${skipped.dup}`,
    );
    return { added: buckets.added.length, pipeline: 0, historyRows: 0, skipped };
  }

  const date = new Date().toISOString().slice(0, 10);
  let pipeline = 0;
  let historyRows = 0;

  if (buckets.added.length > 0) {
    pipeline = await scan.appendToPipeline(buckets.added);
    historyRows += await scan.appendToScanHistory(buckets.added, date, 'added');
  }

  if (recordSkipsInHistory) {
    const skipParts = [
      [buckets.title, 'skipped_title'],
      [buckets.location, 'skipped_location'],
      [buckets.age, 'skipped_age'],
      [buckets.dup, 'skipped_dup'],
    ];
    for (const [offers, status] of skipParts) {
      if (!offers.length) continue;
      historyRows += await scan.appendUnrecordedToScanHistory(offers, date, status);
    }
  }

  if (pipeline > 0 || buckets.added.length > 0) {
    scan.appendScanRunSummary({
      timestamp: new Date().toISOString(),
      status: 'completed',
      companies: 0,
      boards: 0,
      found: jobs.length,
      filteredTitle: skipped.title,
      filteredTier: 0,
      filteredLocation: skipped.location,
      filteredPostingAge: skipped.age,
      filteredSalary: 0,
      filteredContent: 0,
      filteredCooldown: 0,
      dupes: skipped.dup,
      newAdded: pipeline,
      errors: 0,
      filteredBlacklist: 0,
    });
  }

  return { added: buckets.added.length, pipeline, historyRows, skipped };
}