import { readFileSync, existsSync, copyFileSync } from 'node:fs';
import * as yaml from 'js-yaml';
import { CONFIG_PATH, CONFIG_EXAMPLE_PATH, CAREER_OPS_ROOT } from './paths.mjs';
import {
  DEFAULT_INDIA_CARD_DROP_BOARDS,
  hiristMaxExpFromBand,
} from '../../../lib/card-years.mjs';
import { resolveExperienceFilter } from '../../../jd-years.mjs';

export function loadIndiaScanConfig() {
  if (!existsSync(CONFIG_PATH)) {
    if (existsSync(CONFIG_EXAMPLE_PATH)) {
      copyFileSync(CONFIG_EXAMPLE_PATH, CONFIG_PATH);
      console.log(`Created ${CONFIG_PATH} from config.example.yml`);
    } else {
      throw new Error('Missing config — copy config.example.yml to config.yml in local/india-scan/');
    }
  }
  const raw = yaml.load(readFileSync(CONFIG_PATH, 'utf8')) || {};
  return {
    // Second, India-wide remote-only search next to each city search.
    remote_india: Boolean(raw.remote_india),
    remote_india_max_pages: Number(raw.remote_india_max_pages) > 0 ? Number(raw.remote_india_max_pages) : 1,
    boards: raw.boards ?? ['naukri', 'linkedin'],
    keywords: raw.keywords ?? [['backend engineer']],
    // Boards scanned at the same time, one browser tab each. 1 = one after another.
    parallel_boards: Number(raw.parallel_boards) >= 1 ? Math.floor(Number(raw.parallel_boards)) : 8,
    /** Keywords a board never returns anything for: { board: [keyword, …] }. */
    board_keyword_skip: Object.fromEntries(
      Object.entries(raw.board_keyword_skip ?? {}).map(([b, list]) => [
        b.toLowerCase(),
        [].concat(list ?? []).map((k) => String(k).toLowerCase()),
      ]),
    ),
    max_pages: Number(raw.max_pages) > 0 ? Number(raw.max_pages) : 2,
    fetch_full_details: Boolean(raw.fetch_full_details),
    headless: Boolean(raw.headless),
    // LinkedIn: one place or a list. "India" is exact; any other text (a city, "Singapore",
    // "European Union") is searched as typed. There is no "worldwide" — name the places.
    linkedin_locations: [].concat(raw.linkedin_locations ?? raw.linkedin_location ?? 'Hyderabad').map(String),
    linkedin_location: raw.linkedin_location ?? 'Hyderabad',
    linkedin_remote_only: Boolean(raw.linkedin_remote_only),
    linkedin_days: Number(raw.linkedin_days) > 0 ? Number(raw.linkedin_days) : 1,
    // Blank / "India" = all of India; default Hyderabad when unset.
    naukri_location: raw.naukri_location ?? 'Hyderabad',
    foundit_city: raw.foundit_city ?? 'Hyderabad',
    /** Foundit ?experienceRanges= (e.g. "3~3"); omit to derive from profile band. */
    foundit_experience_ranges: raw.foundit_experience_ranges
      ? String(raw.foundit_experience_ranges).trim()
      : '',
    /** Override sidebar jobCities (default Hyderabad uses Hyderabad / Secunderabad, Telangana). */
    foundit_job_cities: raw.foundit_job_cities ? String(raw.foundit_job_cities).trim() : '',
    foundit_job_freshness:
      Number(raw.foundit_job_freshness) > 0 ? Number(raw.foundit_job_freshness) : 1,
    hirist_location: raw.hirist_location ?? 'Hyderabad',
    hirist_scrape_mode: String(raw.hirist_scrape_mode || 'keywords'),
    hirist_categories: Array.isArray(raw.hirist_categories)
      ? raw.hirist_categories.map(String).filter(Boolean)
      : [],
    hirist_min_exp:
      raw.hirist_min_exp != null && raw.hirist_min_exp !== '' ? Number(raw.hirist_min_exp) : null,
    hirist_max_exp:
      raw.hirist_max_exp != null && raw.hirist_max_exp !== ''
        ? Number(raw.hirist_max_exp)
        : loadIndiaExperienceFilter().hiristMaxExp ?? 30,
    hirist_posting_days: Number(raw.hirist_posting_days) > 0 ? Number(raw.hirist_posting_days) : 3,
    indeed_location: raw.indeed_location ?? 'Hyderabad, Telangana',
    instahyre_location: raw.instahyre_location ?? 'Hyderabad',
    cutshort_location: raw.cutshort_location ?? 'Hyderabad',
    cutshort_scrape_mode: String(raw.cutshort_scrape_mode || 'keywords'),
    cutshort_profile_each_category:
      raw.cutshort_profile_each_category !== undefined
        ? Boolean(raw.cutshort_profile_each_category)
        : true,
    cutshort_profile_scrape: raw.cutshort_profile_scrape
      ? String(raw.cutshort_profile_scrape)
      : 'lazy-scroll',
    cutshort_lazy_scroll_max_rounds:
      Number(raw.cutshort_lazy_scroll_max_rounds) > 0
        ? Number(raw.cutshort_lazy_scroll_max_rounds)
        : 40,
    cutshort_lazy_scroll_pause_ms:
      Number(raw.cutshort_lazy_scroll_pause_ms) >= 0
        ? Number(raw.cutshort_lazy_scroll_pause_ms)
        : 1500,
    cutshort_profile_jobs_url: raw.cutshort_profile_jobs_url
      ? String(raw.cutshort_profile_jobs_url)
      : '',
    cutshort_profile_tags_combined: raw.cutshort_profile_tags_combined
      ? String(raw.cutshort_profile_tags_combined)
      : '',
    cutshort_profile_tags: Array.isArray(raw.cutshort_profile_tags)
      ? raw.cutshort_profile_tags.map(String).filter(Boolean)
      : [],
    cutshort_profile_filter_path: raw.cutshort_profile_filter_path
      ? String(raw.cutshort_profile_filter_path)
      : '',
    cutshort_findjobs_max_pages:
      raw.cutshort_findjobs_max_pages != null && raw.cutshort_findjobs_max_pages !== ''
        ? Number(raw.cutshort_findjobs_max_pages)
        : 0,
    cutshort_public_categories: Array.isArray(raw.cutshort_public_categories)
      ? raw.cutshort_public_categories.map(String).filter(Boolean)
      : [],
    peerlist_india_only: raw.peerlist_india_only !== false,
    peerlist_scrape_mode: String(raw.peerlist_scrape_mode || 'keywords'),
    peerlist_categories: Array.isArray(raw.peerlist_categories)
      ? raw.peerlist_categories.map(String).filter(Boolean)
      : [],
    request_delay_ms: Number(raw.request_delay_ms) >= 0 ? Number(raw.request_delay_ms) : 2500,
    // null = no per-run cap (0, negative, or omitted max_new_offers in YAML).
    max_new_offers: (() => {
      if (raw.max_new_offers == null || raw.max_new_offers === '') return null;
      const n = Number(raw.max_new_offers);
      if (!Number.isFinite(n) || n <= 0) return null;
      return n;
    })(),
    // Instahyre list cards hide YoE; public job API has workex_min/max (see lib/instahyre-public-job.mjs).
    instahyre_fetch_yoe:
      raw.instahyre_fetch_yoe !== undefined ? Boolean(raw.instahyre_fetch_yoe) : true,
    instahyre_yoe_page_fallback:
      raw.instahyre_yoe_page_fallback !== undefined ? Boolean(raw.instahyre_yoe_page_fallback) : true,
    instahyre_yoe_concurrency:
      Number(raw.instahyre_yoe_concurrency) >= 1 ? Math.min(Number(raw.instahyre_yoe_concurrency), 4) : 2,
    // Instahyre refuses lookups for about half an hour after several hundred; the rest wait for the next scan.
    instahyre_yoe_max_lookups:
      Number(raw.instahyre_yoe_max_lookups) >= 1 ? Math.floor(Number(raw.instahyre_yoe_max_lookups)) : 150,
    instahyre_yoe_pause_ms:
      Number(raw.instahyre_yoe_pause_ms) >= 0 ? Number(raw.instahyre_yoe_pause_ms) : 450,
  };
}

export function loadPortalsFilters() {
  const portalsPath = `${CAREER_OPS_ROOT}/portals.yml`;
  if (!existsSync(portalsPath)) {
    return { titleFilter: {}, locationFilter: {}, maxPostingAgeDays: 0, priorityPostingAgeHours: 0 };
  }
  const cfg = yaml.load(readFileSync(portalsPath, 'utf8')) || {};
  const experienceFilter = cfg.experience_filter;
  return {
    titleFilter: cfg.title_filter ?? {},
    locationFilter: cfg.location_filter ?? {},
    experienceFilter,
    // max_posting_age_hours (hard cutoff) wins over the legacy max_posting_age_days
    // when set — same rounding rule as scan.mjs's resolveMaxAgeDays, duplicated
    // here because this loader is synchronous and scan.mjs is only reachable via
    // a dynamic import (see pipeline.mjs's getScan()). Rounded to the nearest
    // whole day (min 1) so buildPostingAgeFilter's "non-integer = disabled"
    // contract is never tripped by an hour value that isn't a multiple of 24.
    maxPostingAgeDays: (() => {
      const hours = Number(cfg.max_posting_age_hours);
      if (Number.isFinite(hours) && hours > 0) return Math.max(1, Math.round(hours / 24));
      return cfg.max_posting_age_days ?? 0;
    })(),
    // Freshest-first ordering, not a cutoff (see scan.mjs buildPostingAgePriority).
    priorityPostingAgeHours: cfg.priority_posting_age_hours ?? 0,
  };
}

function loadProfileCandidateYears() {
  const profilePath = `${CAREER_OPS_ROOT}/config/profile.yml`;
  if (!existsSync(profilePath)) return undefined;
  try {
    const raw = yaml.load(readFileSync(profilePath, 'utf8')) || {};
    const c = raw.candidate || {};
    const tr = raw.target_roles || {};
    const years = c.years_of_experience ?? c.years_experience ?? tr.years_experience ?? tr.years_of_experience;
    if (years === undefined || years === null) return undefined;
    if (typeof years === 'number' && Number.isFinite(years)) return years;
    return undefined;
  } catch {
    return undefined;
  }
}

/** Resolved india card experience filter (portals.yml + profile.yml). */
export function loadIndiaExperienceFilter() {
  const { experienceFilter } = loadPortalsFilters();
  const profileYears = loadProfileCandidateYears();
  const resolved = resolveExperienceFilter(experienceFilter, profileYears);
  if (!resolved.enabled) return { enabled: false, resolved };
  const block = experienceFilter && typeof experienceFilter === 'object' ? experienceFilter : {};
  const rawBoards = block.india_card_drop_boards;
  const dropBoards = Array.isArray(rawBoards)
    ? rawBoards.map((b) => String(b).trim().toLowerCase()).filter(Boolean)
    : [...DEFAULT_INDIA_CARD_DROP_BOARDS];
  const dropSet = new Set(dropBoards);
  const requireInstahyre =
    block.instahyre_require_workex !== false && dropSet.has('instahyre');
  const requireWorkexBoards = requireInstahyre ? new Set(['instahyre']) : new Set();
  const hiristRequirePostedAt =
    block.hirist_require_posted_at !== false && dropSet.has('hirist');
  return {
    enabled: true,
    resolved,
    years: resolved.years,
    stretchYears: resolved.stretchYears,
    action: resolved.action,
    dropBoards: dropSet,
    requireWorkexBoards,
    hiristRequirePostedAt,
    hiristMaxExp: hiristMaxExpFromBand(resolved.years, resolved.stretchYears),
  };
}
