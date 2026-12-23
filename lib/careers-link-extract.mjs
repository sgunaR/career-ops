/**
 * Pull likely careers / ATS URLs out of HTML (homepage, Levels company page, etc.).
 */
import { VENDOR_DOMAINS } from './ats-board-url.mjs';

const CAREERS_PATH = /\/(careers?|jobs|join-us|work-with-us|opportunities|hiring|vacancies|openings)(?:\/|$|[?#])/i;

/** @param {string} host */
function isVendorCareersHost(host) {
  const h = host.toLowerCase();
  return VENDOR_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

/** @param {string} host */
function isCareersSubdomain(host) {
  const h = host.toLowerCase();
  return /^(careers|jobs|apply|talent|hire)\./.test(h);
}

/**
 * @param {string} raw
 * @param {string} [base]
 * @returns {string | null}
 */
export function normalizeHarvestedUrl(raw, base) {
  const s = String(raw || '').trim();
  if (!s || s.startsWith('mailto:') || s.startsWith('javascript:') || s.startsWith('#')) return null;
  try {
    const u = base ? new URL(s, base) : new URL(s);
    if (!/^https?:$/i.test(u.protocol)) return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}

/**
 * @param {string} html
 * @param {string} [pageUrl]
 * @returns {string[]}
 */
export function extractCareersUrls(html, pageUrl) {
  if (!html || typeof html !== 'string') return [];
  const out = new Set();
  const push = (raw) => {
    const norm = normalizeHarvestedUrl(raw, pageUrl);
    if (!norm) return;
    let host;
    let path;
    try {
      const u = new URL(norm);
      host = u.hostname;
      path = u.pathname + u.search;
    } catch {
      return;
    }
    if (isVendorCareersHost(host) || isCareersSubdomain(host) || CAREERS_PATH.test(path)) {
      out.add(norm);
    }
  };

  const hrefRe = /\bhref\s*=\s*["']([^"'<>]+)["']/gi;
  let m;
  while ((m = hrefRe.exec(html)) !== null) push(m[1]);

  const bareRe = /https?:\/\/[a-z0-9][-a-z0-9._~:/?#[\]@!$&'()*+,;=%]*/gi;
  while ((m = bareRe.exec(html)) !== null) push(m[0]);

  return [...out];
}

/**
 * @param {string} slug — Levels.fyi slug
 * @returns {string[]}
 */
export function guessCorporateSeedUrls(slug) {
  const s = String(slug || '').trim().toLowerCase();
  if (!s) return [];
  const compact = s.replace(/-/g, '');
  const bases = [...new Set([s, compact].filter((x) => x.length >= 2 && x.length <= 48))];
  /** @type {string[]} */
  const urls = [];
  for (const b of bases) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(b)) continue;
    for (const tld of ['com', 'io']) {
      urls.push(`https://www.${b}.${tld}/careers`);
      urls.push(`https://careers.${b}.${tld}/`);
    }
  }
  return urls;
}