import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { CAREER_OPS_ROOT } from './paths.mjs';
import { loadPortalsFilters, loadIndiaExperienceFilter } from './config.mjs';
import { cardExperienceVerdict, parseCardYearsText } from '../../../lib/card-years.mjs';
import {
  inboxAdmitOffer,
  inboxOfferDuplicateReason,
  loadInboxDedupState,
} from '../../../lib/inbox-offer-dedup.mjs';

const scanModuleUrl = pathToFileURL(join(CAREER_OPS_ROOT, 'scan.mjs')).href;

/** @type {typeof import('../../../scan.mjs') | null} */
let scanMod = null;

async function getScan() {
  if (!scanMod) scanMod = await import(scanModuleUrl);
  return scanMod;
}

export async function buildFiltersFromPortals() {
  const { titleFilter, locationFilter, maxPostingAgeDays, priorityPostingAgeHours } = loadPortalsFilters();
  const experienceCfg = loadIndiaExperienceFilter();
  const scan = await getScan();
  const experience =
    experienceCfg.enabled
      ? {
          enabled: true,
          years: experienceCfg.years,
          stretchYears: experienceCfg.stretchYears,
          action: experienceCfg.action,
          dropBoards: experienceCfg.dropBoards,
          requireWorkexBoards: experienceCfg.requireWorkexBoards,
        }
      : { enabled: false };
  if (experienceCfg.enabled === false && experienceCfg.resolved?.reason) {
    console.warn(`⚠️  ${experienceCfg.resolved.reason}`);
  } else if (experience.enabled) {
    console.log(
      `Experience (card): ${experience.years}y + ${experience.stretchYears}y stretch, action=${experience.action}, drop boards: ${[...experience.dropBoards].join(', ')}`,
    );
  }
  return {
    title: scan.buildTitleFilter(titleFilter),
    location: scan.buildLocationFilter(locationFilter),
    experience,
    hiristMaxExp: experienceCfg.hiristMaxExp,
    hiristRequirePostedAt: experienceCfg.hiristRequirePostedAt === true,
    // Hard cutoff (max_posting_age_hours in portals.yml, e.g. 24h). Undated
    // offers always pass, same convention as scan.mjs.
    age: scan.buildPostingAgeFilter(maxPostingAgeDays),
    // Freshest-first ordering, not a cutoff (priority_posting_age_hours).
    isPriority: scan.buildPostingAgePriority(priorityPostingAgeHours),
  };
}

export async function filterJob(job, filters) {
  if (!filters.title(job.title)) return 'title';
  if (!filters.location(job.location || '', job.url || '', job.title || '')) return 'location';
  if (
    filters.hiristRequirePostedAt &&
    String(job.source || '').toLowerCase() === 'hirist' &&
  !(typeof job.postedAt === 'number' && Number.isFinite(job.postedAt))
  ) {
    return 'age';
  }
  if (filters.age && !filters.age(job.postedAt)) return 'age';
  if (filters.experience?.enabled) {
    const verdict = cardExperienceVerdict(filters.experience, job);
    if (verdict === 'out') return 'experience';
  }
  return null;
}

/** @param {object} job */
export function experienceLabelForJob(job) {
  const parsed = parseCardYearsText(
    [job.experienceText, job.location, job.title, job.url].filter(Boolean).join(' '),
  );
  return parsed?.display ?? '';
}

/** Freshest-and-priority-first, same rule scan.mjs applies outside India. */
export async function sortByFreshness(offers, filters) {
  const scan = await getScan();
  return scan.sortByFreshness(offers, filters.isPriority ?? (() => false));
}

export async function normalizeUrlKey(url) {
  const scan = await getScan();
  return scan.normalizeUrlForDedup(url);
}

/**
 * Cross-board identity for the same role re-listed on Naukri + LinkedIn + Indeed, etc.
 * Returns '' when company or title is missing so we never collapse unknown cards.
 */
export async function companyRoleKey(offer) {
  const company = String(offer?.company || '').trim();
  const title = String(offer?.title || '').trim();
  if (!company || !title || /^(unknown|india-scan|naukri|linkedin|foundit|hirist|cutshort|instahyre|indeed-india|peerlist|wellfound)$/i.test(company)) {
    return '';
  }
  const scan = await getScan();
  return scan.companyRoleDedupKey(company, title);
}

/**
 * Append offers so the web dashboard sees them:
 * - data/pipeline.md  → Inbox / Pipeline page
 * - data/scan-history.tsv → What's New / freshness
 *
 * Uses the same writers as npm run scan (scan.mjs).
 */
export async function appendOffers(offers, { dryRun = false } = {}) {
  if (offers.length === 0) return;
  const scan = await getScan();
  const date = new Date().toISOString().slice(0, 10);
  if (dryRun) {
    for (const o of offers) {
      console.log(`  + [dry-run] ${o.company} | ${o.title} | ${o.url}`);
    }
    return;
  }
  await scan.appendToPipeline(offers);
  await scan.appendToScanHistory(offers, date, 'added');
}

/**
 * Record india-scan sightings in data/scan-history.tsv (same statuses as scan.mjs).
 * Filtered and duplicate rows are visibility-only (`skipped_*`); they do not block rescans.
 *
 * @param {{ title?: object[], location?: object[], age?: object[], dup?: object[], deferred?: object[] }} buckets
 */
export async function recordScanHistory(buckets, { dryRun = false } = {}) {
  if (dryRun) return 0;
  const scan = await getScan();
  const date = new Date().toISOString().slice(0, 10);
  let rows = 0;
  const parts = [
    [buckets.title, 'skipped_title'],
    [buckets.location, 'skipped_location'],
    [buckets.age, 'skipped_age'],
    [buckets.experience, 'skipped_experience'],
    [buckets.dup, 'skipped_dup'],
    [buckets.deferred, 'added'],
  ];
  for (const [offers, status] of parts) {
    if (!offers?.length) continue;
    rows += await scan.appendUnrecordedToScanHistory(offers, date, status);
  }
  return rows;
}

/**
 * Record one run row in data/scan-runs.tsv so `node stats.mjs` trends include india-scan.
 * (Web dashboard does not render this file; CLI stats does.)
 */
export async function recordScanRun(counters, { dryRun = false } = {}) {
  if (dryRun) return;
  const scan = await getScan();
  scan.appendScanRunSummary({
    timestamp: new Date().toISOString(),
    status: 'completed',
    companies: 0,
    boards: counters.boards ?? 0,
    found: counters.found ?? 0,
    filteredTitle: counters.filteredTitle ?? 0,
    filteredTier: 0,
    filteredLocation: counters.filteredLocation ?? 0,
    filteredPostingAge: counters.filteredAge ?? 0,
    filteredSalary: 0,
    filteredContent: 0,
    filteredCooldown: 0,
    dupes: counters.dupes ?? 0,
    newAdded: counters.newAdded ?? 0,
    errors: counters.errors ?? 0,
    filteredBlacklist: 0,
    filteredVisa: 0,
    filteredPostedDate: 0,
    filteredCountryEligibility: 0,
  });
}

/** @deprecated Use loadInboxDedupForWriters — includes URL + company+role keys. */
export async function loadSeenUrlSet() {
  const dedup = await loadInboxDedupForWriters();
  return dedup.seen;
}

export async function loadInboxDedupForWriters() {
  const scan = await getScan();
  const portalsPath = join(CAREER_OPS_ROOT, 'portals.yml');
  const config = existsSync(portalsPath) ? yaml.load(readFileSync(portalsPath, 'utf8')) || {} : {};
  return loadInboxDedupState(scan, config);
}

/**
 * Keys of every job already in scan-history (kept, filtered or duplicate) or in the inbox: reading
 * them again adds nothing, so scrapers stop paging once they reach only these.
 */
export async function loadKnownUrls() {
  const scan = await getScan();
  const urlKey = (url) => scan.seenJobKey(url || '');
  const knownUrls = new Set((await loadInboxDedupForWriters()).seen);
  if (existsSync(scan.SCAN_HISTORY_PATH)) {
    for (const line of readFileSync(scan.SCAN_HISTORY_PATH, 'utf8').split('\n').slice(1)) {
      const cells = line.split('\t');
      const url = cells[0];
      // "Too old" depended on the hour of that scan, so it does not make a job known.
      if (url && cells[5] !== 'skipped_age') knownUrls.add(urlKey(url));
    }
  }
  return { knownUrls, urlKey };
}

/** The board's own name stands in for a missing company: it says nothing about who is hiring. */
const forDedup = (offer) =>
  String(offer.company || '').toLowerCase() === String(offer.source || '').toLowerCase() ? { ...offer, company: '' } : offer;

export async function inboxDuplicateReason(offer, dedup) {
  const scan = await getScan();
  return inboxOfferDuplicateReason(forDedup(offer), dedup, scan);
}

export async function inboxAdmit(offer, dedup) {
  const scan = await getScan();
  inboxAdmitOffer(forDedup(offer), dedup, scan);
}
