/**
 * Recency window for Levels.fyi job search and local ATS scanners only.
 * India boards and npm run scan still follow portals.yml (max_posting_age_hours / days).
 */
export const ATS_MAX_POSTING_AGE_DAYS = 10;

/**
 * @param {unknown} value — user override (days)
 * @returns {number}
 */
export function resolveAtsPostingAgeDays(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) {
    return Math.min(n, ATS_MAX_POSTING_AGE_DAYS);
  }
  return ATS_MAX_POSTING_AGE_DAYS;
}