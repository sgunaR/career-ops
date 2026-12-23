/**
 * Build Levels.fyi search-jobs queries + location from user config layers.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCareerOpsRoot } from '../path-resolver.mjs';
import { loadYaml } from './yaml-document.mjs';
import { resolveAtsPostingAgeDays } from './ats-recency.mjs';

const DEFAULT_MAX_QUERIES = 15;

/** @param {string} s */
function normQuery(s) {
  return String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Dedupe queries; prefer longer phrases when one is a substring of another. */
export function dedupeQueries(raw) {
  const seen = new Set();
  const list = [];
  for (const q of raw) {
    const n = normQuery(q);
    if (!n || n.length < 3 || seen.has(n)) continue;
    seen.add(n);
    list.push(n);
  }
  list.sort((a, b) => b.length - a.length);
  const out = [];
  for (const q of list) {
    if (out.some((x) => x.includes(q) && x !== q)) continue;
    out.push(q);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

function flattenIndiaKeywords(doc) {
  const raw = doc?.keywords;
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      out.push(entry);
      continue;
    }
    if (Array.isArray(entry)) {
      for (const part of entry) {
        if (typeof part === 'string') out.push(part);
      }
    }
  }
  return out;
}

function queriesFromTitleFilter(portals) {
  const pos = portals?.title_filter?.positive;
  if (!Array.isArray(pos)) return [];
  const searchable = pos
    .map((p) => String(p).trim())
    .filter((p) => p.length >= 4 && !/^[A-Z]{2,}$/.test(p.replace(/\s/g, '')));
  return dedupeQueries(searchable);
}

function readYaml(path) {
  if (!existsSync(path)) return null;
  return loadYaml(readFileSync(path, 'utf8'));
}

/**
 * @param {string} [root]
 * @returns {{
 *   queries: string[];
 *   locationLabel: string;
 *   locationSlug: string | null;
 *   sources: string[];
 *   limit: number;
 *   maxPagesPerQuery: number;
 *   postedWithinDays: number;
 * }}
 */
export function loadLevelsSearchPlan(root = getCareerOpsRoot()) {
  const overlay = readYaml(join(root, 'config', 'levels-fyi-search.yml')) || {};
  const profile = readYaml(join(root, 'config', 'profile.yml')) || {};
  const portals = readYaml(process.env.CAREER_OPS_PORTALS || join(root, 'portals.yml')) || {};
  const indiaPath = join(root, 'local', 'india-scan', 'config.yml');
  const india = existsSync(indiaPath) ? readYaml(indiaPath) : null;

  const sources = [];
  /** @type {string[]} */
  let queries = [];
  if (Array.isArray(overlay.queries) && overlay.queries.length) {
    queries = dedupeQueries(overlay.queries.map(String));
    sources.push('config/levels-fyi-search.yml');
  } else if (india) {
    queries = dedupeQueries(flattenIndiaKeywords(india));
    if (queries.length) sources.push('local/india-scan/config.yml (keywords)');
  }
  if (!queries.length) {
    queries = queriesFromTitleFilter(portals);
    if (queries.length) sources.push('portals.yml (title_filter.positive)');
  }
  const maxQ = Number(overlay.max_queries) > 0 ? Number(overlay.max_queries) : DEFAULT_MAX_QUERIES;
  queries = queries.slice(0, maxQ);

  const profileCity = profile?.location?.city;
  const candidateLoc = profile?.candidate?.location;
  let locationLabel =
    overlay.location_label ||
    india?.naukri_location ||
    profileCity ||
    (typeof candidateLoc === 'string' ? candidateLoc.split(',')[0] : null) ||
    'Hyderabad';
  locationLabel = String(locationLabel).trim();

  const locationSlug =
    typeof overlay.location_slug === 'string' && overlay.location_slug.trim()
      ? overlay.location_slug.trim()
      : null;

  const pipelineOverlay =
    overlay.pipeline && typeof overlay.pipeline === 'object' ? overlay.pipeline : {};

  /** @type {'tracked-roles' | 'trust-levels-search' | 'none'} */
  let titleGate = 'tracked-roles';
  if (
    pipelineOverlay.title_gate === 'tracked-roles' ||
    pipelineOverlay.title_gate === 'portals-title' ||
    pipelineOverlay.title_gate === 'portals'
  ) {
    titleGate = 'tracked-roles';
  } else if (pipelineOverlay.title_gate === 'trust-levels-search' || pipelineOverlay.title_gate === 'trust') {
    titleGate = 'trust-levels-search';
  } else if (pipelineOverlay.title_gate === 'none') {
    titleGate = 'none';
  }

  const recordSkipsInHistory = pipelineOverlay.record_skips_in_history === true;

  return {
    queries,
    locationLabel,
    locationSlug,
    sources,
    limit: Number(overlay.limit) > 0 ? Math.min(25, Number(overlay.limit)) : 25,
    maxPagesPerQuery: Number(overlay.max_pages_per_query) > 0 ? Number(overlay.max_pages_per_query) : 4,
    postedWithinDays: resolveAtsPostingAgeDays(overlay.posted_within_days),
    pipeline: { titleGate, recordSkipsInHistory },
  };
}