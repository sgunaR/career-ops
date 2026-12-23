/**
 * Dedupe Levels search-jobs rows by posting URL before pipeline ingest.
 */
import { levelsJobToOffer } from './levels-fyi-pipeline.mjs';

/**
 * @param {object[]} jobs
 * @returns {object[]}
 */
export function dedupeLevelsJobsByUrl(jobs) {
  /** @type {Map<string, object>} */
  const byUrl = new Map();
  for (const job of jobs) {
    const offer = levelsJobToOffer(job, { query: job._searchQuery });
    if (!offer?.url) continue;
    const key = offer.url;
    const prev = byUrl.get(key);
    if (!prev) {
      byUrl.set(key, { ...job });
      continue;
    }
    const q1 = prev._searchQuery ? String(prev._searchQuery) : '';
    const q2 = job._searchQuery ? String(job._searchQuery) : '';
    if (q2 && q1 && !q1.includes(q2)) {
      prev._searchQuery = `${q1}|${q2}`;
    } else if (q2 && !q1) {
      prev._searchQuery = q2;
    }
  }
  return [...byUrl.values()];
}