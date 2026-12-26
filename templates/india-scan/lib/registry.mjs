import { createNaukriScraper } from './scrapers/naukri.mjs';
import { createLinkedInScraper } from './scrapers/linkedin.mjs';
import { createInstahyreScraper } from './scrapers/instahyre.mjs';
import { createCutshortScraper } from './scrapers/cutshort.mjs';
import { createFounditScraper } from './scrapers/foundit.mjs';
import { createHiristScraper } from './scrapers/hirist.mjs';
import { createIndeedIndiaScraper } from './scrapers/indeed-india.mjs';
import { createPeerlistScraper } from './scrapers/peerlist.mjs';

/** @typedef {import('./scraper-base.mjs').BaseScraper} BaseScraper */

export const IMPLEMENTED_BOARDS = [
  'naukri',
  'linkedin',
  'instahyre',
  'cutshort',
  'foundit',
  'hirist',
  'indeed-india',
  'peerlist',
];

/** Intentionally deferred (user request / product fit). */
export const PLANNED_BOARDS = ['apna'];

/**
 * @param {string} name
 * @param {ReturnType<import('./config.mjs').loadIndiaScanConfig>} config
 * @returns {BaseScraper | null}
 */
export function getScraper(name, config) {
  if (name === 'naukri') return createNaukriScraper(config);
  if (name === 'linkedin') return createLinkedInScraper(config);
  if (name === 'instahyre') return createInstahyreScraper(config);
  if (name === 'cutshort') return createCutshortScraper(config);
  if (name === 'foundit') return createFounditScraper(config);
  if (name === 'hirist') return createHiristScraper(config);
  if (name === 'indeed-india') return createIndeedIndiaScraper(config);
  if (name === 'peerlist') return createPeerlistScraper(config);
  return null;
}

/**
 * What "remote, anywhere in India" is called on each board (checked live 2026-12-25).
 * Not listed: cutshort (its profile feed has no city limit), peerlist (already India-wide),
 * foundit (no working remote facet found) and linkedin (its logged-out listing endpoint ignores
 * the f_WT workplace filter, so office jobs came back and were labelled remote; checked 2026-12-26).
 */
const REMOTE_INDIA_OVERRIDES = {
  naukri: { naukri_location: 'India', naukri_remote_only: true },
  instahyre: { instahyre_location: 'Work From Home' },
  hirist: { hirist_location: 'Remote' },
  'indeed-india': { indeed_location: 'Remote' },
};

/**
 * Scraper for the extra India-wide remote search, or null when it is off or unsupported.
 * @param {string} name
 * @param {ReturnType<import('./config.mjs').loadIndiaScanConfig>} config
 * @returns {BaseScraper | null}
 */
export function getRemoteIndiaScraper(name, config) {
  const overrides = config.remote_india ? REMOTE_INDIA_OVERRIDES[name] : null;
  return overrides ? getScraper(name, { ...config, ...overrides }) : null;
}

/**
 * City results plus the remote results they do not already contain. A remote row is labelled
 * "Remote (…)", since boards often print only the office city, which the location filter drops.
 */
export function mergeRemoteJobs(cityJobs, remoteJobs) {
  const seen = new Set(cityJobs.map((j) => j.url));
  const extra = [];
  for (const job of remoteJobs) {
    if (!job.url || seen.has(job.url)) continue;
    seen.add(job.url);
    const place = String(job.location || '').trim();
    const location = /\bremote\b/i.test(place) ? place : place ? `Remote (${place})` : 'Remote';
    extra.push({ ...job, location });
  }
  return [...cityJobs, ...extra];
}
