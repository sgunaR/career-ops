// Shared helpers for the local parsers (scan_method: local_parser in portals.yml).
// Each parser prints `{ "jobs": [...] }` to stdout; scan.mjs applies the usual filters.
// User-owned (gitignored local/): git pull / update-system never touch these.

const UA = 'career-ops-local-parser (+personal job search; low volume)';

export async function getJson(url, { timeoutMs = 12000 } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** epoch ms from an epoch (s or ms), or a Date.parse-able string. undefined when unusable. */
export function toEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n < 1_000_000_000_000 ? n * 1000 : n;
    // "2026-09-21T12:55:11" has no zone: read it as UTC so the age maths is stable.
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value.trim()) ? `${value.trim()}Z` : value;
    const p = Date.parse(iso);
    return Number.isNaN(p) ? undefined : p;
  }
  return undefined;
}

export const clean = (v) => (typeof v === 'string' ? v.trim() : '');

export function emit(jobs) {
  process.stdout.write(JSON.stringify({ jobs }));
}

export function fail(err) {
  process.stderr.write(`${err?.message ?? err}\n`);
  process.exit(1);
}
