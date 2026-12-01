/**
 * Aggregates role and years-of-experience signals from data/scan-history.tsv
 * (and optionally pipeline.md). Pure functions only — no filesystem.
 */

import { parseScanHistory, roleFamily } from "./posting-season.mjs";

/** Boards the local India scanner writes to scan-history (`local/india-scan`). */
export const INDIA_SCRAPE_PORTALS = Object.freeze([
  "naukri",
  "linkedin",
  "instahyre",
  "cutshort",
  "foundit",
  "hirist",
  "indeed-india",
  "peerlist",
  "wellfound",
]);

/**
 * Parse a minimum / maximum years figure from a posting URL or title.
 * Naukri slugs are the richest source (`2-to-4-years`, `0-to-2-years`).
 *
 * @param {{ url?: string, title?: string }} row
 * @returns {{ min: number, max: number | null, label: string } | null}
 */
export function extractYearsFromPosting(row) {
  const url = String(row?.url ?? "").toLowerCase();
  const title = String(row?.title ?? "").toLowerCase();
  const hay = `${url} ${title}`;

  let match = hay.match(/(\d+(?:\.\d+)?)-to-(\d+(?:\.\d+)?)-years/);
  if (match) {
    const min = Number(match[1]);
    const max = Number(match[2]);
    return { min, max, label: rangeLabel(min, max) };
  }

  match = hay.match(/(\d+(?:\.\d+)?)\s*(?:to|-)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/);
  if (match) {
    const min = Number(match[1]);
    const max = Number(match[2]);
    return { min, max, label: rangeLabel(min, max) };
  }

  match = hay.match(/\b(?:minimum|min\.?)\s*(\d+(?:\.\d+)?)\s*(?:\+|plus)?\s*(?:years?|yrs?)\b/);
  if (match) {
    const min = Number(match[1]);
    return { min, max: null, label: `${formatYear(min)}+ yrs` };
  }

  match = hay.match(/\b(\d+(?:\.\d+)?)\s*\+\s*(?:years?|yrs?)\b/);
  if (match) {
    const min = Number(match[1]);
    return { min, max: null, label: `${formatYear(min)}+ yrs` };
  }

  match = hay.match(/\b(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b/);
  if (match) {
    const min = Number(match[1]);
    return { min, max: null, label: `${formatYear(min)} yrs` };
  }

  return null;
}

function formatYear(value) {
  return Number.isInteger(value) ? String(value) : String(value);
}

function rangeLabel(min, max) {
  return `${formatYear(min)}–${formatYear(max)} yrs`;
}

function minYearBucket(min) {
  if (min == null || !Number.isFinite(min)) return "unknown";
  if (min >= 10) return "10+";
  return formatYear(min);
}

function tally(rows, keyFn, limit = 12) {
  const counts = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = rows.length || 1;
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count, pct: (count / total) * 100 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function dedupeLatestByUrl(rows) {
  const map = new Map();
  for (const row of rows) map.set(row.url, row);
  return [...map.values()];
}

function normalizeTitle(title) {
  return String(title ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {string} scanHistoryText - full scan-history.tsv contents
 * @param {{ lane?: "india" | "all", status?: "added" | "any" }} [options]
 */
export function computeScrapeMarketStats(scanHistoryText, options = {}) {
  const lane = options.lane === "all" ? "all" : "india";
  const statusMode = options.status === "any" ? "any" : "added";

  const parsed = scanHistoryText ? parseScanHistory(scanHistoryText) : [];
  let rows = parsed.filter((row) => row?.url);
  if (lane === "india") {
    const portals = new Set(INDIA_SCRAPE_PORTALS);
    rows = rows.filter((row) => portals.has(String(row.portal ?? "").toLowerCase()));
  }

  const seen = dedupeLatestByUrl(rows);
  const added = seen.filter((row) => String(row.status ?? "").toLowerCase() === "added");
  const working = statusMode === "any" ? seen : added;

  const withYears = [];
  for (const row of working) {
    const years = extractYearsFromPosting(row);
    if (years) withYears.push({ row, years });
  }

  return {
    lane,
    statusMode,
    coverage: {
      rowsInFile: parsed.length,
      uniqueSeen: seen.length,
      uniqueAdded: added.length,
      analyzed: working.length,
      withYearsHint: withYears.length,
    },
    portals: tally(working, (row) => String(row.portal ?? "unknown").toLowerCase(), 20),
    roleFamilies: tally(working, (row) => roleFamily(row.title), 12),
    titles: tally(working, (row) => normalizeTitle(row.title), 18),
    minYears: tally(withYears, ({ years }) => minYearBucket(years.min), 16),
    yearRanges: tally(withYears, ({ years }) => years.label, 16),
  };
}