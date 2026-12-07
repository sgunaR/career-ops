/**
 * Who counts as a good referral *connect* (not long-term network nurture).
 */

import { detectSeniority, isReferralPeerSeniority } from "./network-suggest.mjs";

export const REFERRAL_PEERS_PER_COMPANY = 3;
export const REFERRAL_COMPANIES_PER_DAY = 3;

export function cleanPeerName(name) {
  return String(name || "")
    .split("•")[0]
    .split("·")[0]
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanPeerTitle(title, name) {
  let t = String(title || "");
  t = t.replace(/^•\s*\d+(?:st|nd|rd)\+\s*/i, "");
  t = t.replace(/^\d+(?:st|nd|rd)\+\s*/i, "");
  const n = cleanPeerName(name);
  if (n) t = t.replace(n, "");
  t = t.split(/Connect\s*$/i)[0];
  t = t.split(/\bFollow\s*$/i)[0];
  t = t.split(/Current:/i)[0];
  t = t.split(/Past:/i)[0];
  return t.replace(/\s+/g, " ").trim().slice(0, 96);
}

/**
 * Mid-range craft peers — not founders/exec/recruiters/interns.
 */
export function isGoodReferralPeer(name, title) {
  const blob = `${cleanPeerName(name)} ${cleanPeerTitle(title, name)}`;
  if (!blob.trim()) return false;
  if (/\b(recruiter|talent acquisition|sourcer|staffing|human resources|\bhr\b)\b/i.test(blob)) {
    return false;
  }
  if (/\b(founder|co-?founder|owner|\bceo\b|\bcto\b|\bcfo\b|chief\b|president|managing director)\b/i.test(blob)) {
    return false;
  }
  const sen = detectSeniority(blob);
  if (sen === "exec" || sen === "intern") return false;
  return isReferralPeerSeniority(sen);
}

/** Lower = better (prefer mid/senior IC peers). */
export function peerSortKey(name, title) {
  const sen = detectSeniority(`${name} ${title}`);
  const rank = { mid: 0, senior: 1, junior: 2, lead: 3, unknown: 4, exec: 9, intern: 9 };
  return rank[sen] ?? 5;
}

export function normalizeCompanyKey(company) {
  return String(company || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function keysOverlap(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return true;
  const at = new Set(a.split(/\s+/).filter((w) => w.length > 2));
  const bt = new Set(b.split(/\s+/).filter((w) => w.length > 2));
  for (const w of at) {
    if (bt.has(w)) return true;
  }
  return false;
}

/** Title says they work elsewhere (e.g. "SDE @ Amazon" when searching CirclePe). */
export function titleIndicatesOtherEmployer(title, company) {
  const t = String(title || "");
  const target = normalizeCompanyKey(company);
  if (!target) return false;
  const at = t.match(/@\s*([^·|•,\n]+)/);
  const atCo = at ? normalizeCompanyKey(at[1]) : "";
  if (atCo && !keysOverlap(atCo, target)) return true;
  const atWord = t.match(/\bat\s+([A-Za-z0-9][^·|•,\n]+)/i);
  const atWordCo = atWord ? normalizeCompanyKey(atWord[1]) : "";
  if (atWordCo && !keysOverlap(atWordCo, target)) return true;
  return false;
}

/**
 * @param {Array<{ company?: string, name?: string, title?: string, status?: string }>} rows
 * @param {string} company
 */
export function countGoodPeersForCompany(rows, company) {
  const key = normalizeCompanyKey(company);
  let n = 0;
  for (const r of rows || []) {
    if (String(r.status || "") === "skip") continue;
    if (normalizeCompanyKey(r.company) !== key) continue;
    if (isGoodReferralPeer(r.name, r.title)) n++;
  }
  return n;
}

/**
 * @param {Array<{ company: string }>} companies
 * @param {Array<{ company?: string, name?: string, title?: string, status?: string }>} rows
 * @param {number} [minPer]
 */
export function companiesNeedingPeers(companies, rows, minPer = REFERRAL_PEERS_PER_COMPANY) {
  return (companies || []).filter(
    (c) => countGoodPeersForCompany(rows, c.company) < minPer,
  );
}