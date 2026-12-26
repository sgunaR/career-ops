/**
 * Instahyre and Hirist print "Company - Role" as one heading and give no company field. Without
 * the split every job is saved under the board's name, and the company+role duplicate check can
 * never match it to the same job on another board (2026-12-26).
 */

const slugify = (s) =>
  String(s || '').toLowerCase().replace(/\+/g, ' plus ').replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every way to read `heading` as company + role, shortest company first. */
function splits(heading) {
  const parts = String(heading || '').replace(/\s+/g, ' ').trim().split(' - ');
  return parts.slice(1).map((_, i) => ({
    company: parts.slice(0, i + 1).join(' - ').trim(),
    title: parts.slice(i + 1).join(' - ').trim(),
  })).filter((s) => s.company && s.title);
}

/** Instahyre: always "Company - Role"; the link (/job-<id>-<role>-at-<company>-<cities>/) settles a name with its own " - ". */
export function splitInstahyreHeading(heading, url = '') {
  const all = splits(heading);
  const slug = String(url).match(/\/job-\d+-([^/?#]+)/)?.[1] ?? '';
  return all.find((s) => slug.startsWith(`${slugify(s.title)}-at-`)) ?? all[0] ?? { company: '', title: String(heading || '').trim() };
}

const ROLE_RE =
  /\b(engineer(ing)?|developer|development|architect|consultant|analyst|administrator|admin|manager|director|lead|specialist|scientist|programmer|tester|sdet|sde|intern|trainee|head|principal|associate|expert|executive|officer|designer|support|full.?stack|front.?end|back.?end|devops|devsecops|sre|qa)\b/i;
/** A lone technology is a topic ("SAP - Integration Consultant"), not an employer. */
const TECH_RE = /^(sap|java|python|golang|node(\.?js)?|react(\.?js)?|angular|\.net|php|aws|azure|gcp|ai|ml|ai\/ml|llm|data|cloud|kubernetes|salesforce|android|ios)\b[\s/&+]*(btp|cpi|hana|abap|ml)?$/i;

/** Hirist: the company is optional, so take it only when the front is no role and the rest is one. */
export function splitHiristHeading(heading) {
  const s = splits(heading)[0];
  if (!s || ROLE_RE.test(s.company) || TECH_RE.test(s.company) || !ROLE_RE.test(s.title)) {
    return { company: '', title: String(heading || '').trim() };
  }
  return s;
}
