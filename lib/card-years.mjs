// @ts-check
/**
 * Years-of-experience on india-scan (and similar) listing cards — not full JD parse.
 * Conservative: only used to drop when the card states a clear floor above the band.
 */

const YOE_RE =
  /\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*(?:yrs?|years?)\b|\b(\d{1,2})\s*\+\s*(?:yrs?|years?)(?:\s+exp(?:erience)?)?\b|\b(\d{1,2})yrs\+\b|\b(\d{1,2})\s+(?:to|-)\s+(\d{1,2})\s*(?:yrs?|years?)\b|\b(\d{1,2})\s*(?:yrs?|years?)(?:\s+exp(?:erience)?)?\b/gi;

/** Boards allowed to drop rows on card YoE (experimental boards parse but do not drop by default). */
export const DEFAULT_INDIA_CARD_DROP_BOARDS = ['naukri', 'hirist', 'peerlist', 'cutshort', 'foundit'];

/**
 * @typedef {{ min: number, max: number|null, display: string, confident: boolean }} CardYears
 */

/**
 * @param {string} text
 * @returns {CardYears|null}
 */
export function parseCardYearsText(text) {
  if (!text || typeof text !== 'string') return null;
  const norm = text.replace(/\s+/g, ' ').trim();
  if (!norm) return null;
  const urlSlug = norm.match(/-(\d{1,2})-to-(\d{1,2})-years/i);
  if (urlSlug) {
    const floor = Number(urlSlug[1]);
    const ceiling = Number(urlSlug[2]);
    if (Number.isFinite(floor) && Number.isFinite(ceiling)) {
      return { min: floor, max: ceiling, display: `${floor}-${ceiling}`, confident: true };
    }
  }
  if (/\bfresher\b/i.test(norm) && !YOE_RE.test(norm)) {
    return { min: 0, max: 0, display: 'Fresher', confident: true };
  }

  /** @type {{ floor: number, ceiling: number|null, raw: string }[]} */
  const hits = [];
  YOE_RE.lastIndex = 0;
  for (const m of norm.matchAll(YOE_RE)) {
    const raw = m[0];
    if (/lpa|₹|inr|salary|lac/i.test(raw)) continue;
    let floor;
    let ceiling = null;
    if (m[1] != null && m[2] != null) {
      floor = Number(m[1]);
      ceiling = Number(m[2]);
    } else if (m[3] != null) {
      floor = Number(m[3]);
    } else if (m[4] != null) {
      floor = Number(m[4]);
    } else if (m[5] != null && m[6] != null) {
      floor = Number(m[5]);
      ceiling = Number(m[6]);
    } else if (m[7] != null) {
      floor = Number(m[7]);
    } else continue;
    if (!Number.isFinite(floor) || floor < 0 || floor > 60) continue;
    if (ceiling != null && (!Number.isFinite(ceiling) || ceiling < floor)) ceiling = null;
    hits.push({ floor, ceiling, raw });
  }
  if (!hits.length) return null;
  const lowest = hits.reduce((a, b) => (b.floor < a.floor ? b : a));
  const display =
    lowest.ceiling != null ? `${lowest.floor}-${lowest.ceiling}` : lowest.raw.replace(/\s+exp(erience)?/i, '').trim();
  return { min: lowest.floor, max: lowest.ceiling, display, confident: true };
}

/**
 * @param {CardYears|null} parsed
 * @param {{ years: number, stretchYears: number }} band
 * @returns {'in'|'out'|'unknown'}
 */
export function classifyCardYears(parsed, band) {
  if (!parsed || !parsed.confident || parsed.min == null) return 'unknown';
  if (parsed.min <= band.years + band.stretchYears) return 'in';
  return 'out';
}

/**
 * @param {{ enabled: boolean, years?: number, stretchYears?: number, action?: string, dropBoards?: Set<string>, requireWorkexBoards?: Set<string> }} cfg
 * @param {{ source?: string, experienceText?: string, title?: string, location?: string, salary?: string, url?: string }} offer
 * @returns {'in'|'out'|'unknown'|null} null = filter off
 */
export function cardExperienceVerdict(cfg, offer) {
  if (!cfg.enabled || typeof cfg.years !== 'number') return null;
  const source = String(offer.source || '').toLowerCase();
  const parts = [
    offer.experienceText,
    offer.salary,
    offer.location,
    offer.title,
    offer.url,
  ].filter(Boolean);
  let parsed = null;
  for (const p of parts) {
    parsed = parseCardYearsText(String(p));
    if (parsed) break;
  }
  const verdict = classifyCardYears(parsed, { years: cfg.years, stretchYears: cfg.stretchYears ?? 1 });
  if (verdict === 'out' && cfg.action === 'drop') {
    const boards = cfg.dropBoards;
    if (boards && boards.size > 0 && !boards.has(source)) return 'unknown';
  }
  if (
    verdict === 'unknown' &&
    cfg.action === 'drop' &&
    cfg.requireWorkexBoards?.has(source) &&
    !String(offer.experienceText || '').trim()
  ) {
    const boards = cfg.dropBoards;
    if (!boards || boards.size === 0 || boards.has(source)) return 'out';
  }
  return verdict;
}

/**
 * Hirist search URL ceiling from candidate band (site filter, not per-card).
 * @param {number} years
 * @param {number} stretchYears
 * @returns {number}
 */
export function hiristMaxExpFromBand(years, stretchYears) {
  const cap = Math.ceil(years + stretchYears + 2);
  return Math.min(30, Math.max(3, cap));
}

/**
 * Hirist URL minexp/maxexp from candidate band (sidebar experience filter).
 * @param {number} years
 * @param {number} stretchYears
 * @returns {{ minExp: number, maxExp: number }}
 */
export function hiristExpBandFromProfile(years, stretchYears) {
  const minExp = Math.max(0, Math.floor(years));
  const maxExp = Math.min(30, Math.max(minExp, Math.ceil(years + (stretchYears ?? 1))));
  return { minExp, maxExp };
}

/**
 * Foundit sidebar `experienceRanges` (min~max, overlap filter on job requirement).
 * @param {number} years
 * @param {number} stretchYears
 * @returns {string}
 */
export function founditExperienceRangesFromBand(years, stretchYears) {
  const min = 0;
  const max = Math.min(15, Math.max(1, Math.ceil(years + (stretchYears ?? 1))));
  return `${min}~${max}`;
}