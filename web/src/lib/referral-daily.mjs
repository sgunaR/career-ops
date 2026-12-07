/**
 * Daily Referral Connects — tactical connect queue at funnel employers.
 *
 * Distinct from data/network.md (long-term nurture) and from Connections.csv
 * (your existing 1st-degree export for warm intros). This file tracks *today's*
 * fresh 2nd-degree targets and invite outcomes.
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildSuggestions,
  linkedinProfileKey,
  peopleSearchUrl,
  PEER_TITLE_QUERIES,
} from "./network-suggest.mjs";
import {
  REFERRAL_PEERS_PER_COMPANY,
  REFERRAL_COMPANIES_PER_DAY,
  normalizeCompanyKey,
  isGoodReferralPeer,
  cleanPeerName,
  cleanPeerTitle,
} from "./referral-peer.mjs";

export { REFERRAL_PEERS_PER_COMPANY, REFERRAL_COMPANIES_PER_DAY };
export const REFERRAL_DAILY_VERSION = 1;

export const REFERRAL_STATUSES = ["pending", "invited", "connected", "skip"];

const SKIP_STATUS = new Set(["SKIP", "Discarded", "Rejected"]);

const HEADER_DOC = `# Referral Connects (daily)

Tactical LinkedIn connect queue for referral paths at employers in your apply funnel (Evaluated ≥ 4.0).

- **This file** — dated batches of people to connect with + invite status.
- **\`data/network.md\`** — optional long-term relationship board (Network page).
- **\`data/Connections.csv\`** — existing 1st-degree links; not the daily queue.

Never auto-send invites. Run discovery: \`node referral-daily.mjs run\` or web **Referrals** page.

`;

const ROW_HEADER =
  "| Status | Name | Title | Company | LinkedIn | Tracker# | Notes |";
const ROW_DIVIDER =
  "|--------|------|-------|---------|----------|----------|-------|";

function scoreNum(score) {
  const m = String(score || "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export function referralPaths(dataRoot) {
  const root = String(dataRoot || ".");
  return {
    connects: path.join(root, "data", "referral-connects.md"),
    state: path.join(root, "data", "referral-state.json"),
  };
}

export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cell(v, max = 200) {
  return String(v ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\|/g, "/")
    .trim()
    .slice(0, max);
}

export function defaultReferralState() {
  return {
    version: REFERRAL_DAILY_VERSION,
    companyCursor: 0,
    lastRunDate: null,
    seenSlugs: [],
  };
}

/**
 * @param {unknown} raw
 */
export function normalizeReferralState(raw) {
  const base = defaultReferralState();
  if (!raw || typeof raw !== "object") return base;
  const o = /** @type {Record<string, unknown>} */ (raw);
  const seen = Array.isArray(o.seenSlugs)
    ? [...new Set(o.seenSlugs.map((s) => String(s).toLowerCase()).filter(Boolean))]
    : [];
  return {
    version: Number(o.version) || REFERRAL_DAILY_VERSION,
    companyCursor: Number.isFinite(o.companyCursor) ? Number(o.companyCursor) : 0,
    lastRunDate: o.lastRunDate ? String(o.lastRunDate) : null,
    seenSlugs: seen,
  };
}

export function loadReferralState(dataRoot) {
  const { state } = referralPaths(dataRoot);
  try {
    const raw = JSON.parse(fs.readFileSync(state, "utf8"));
    return normalizeReferralState(raw);
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      return defaultReferralState();
    }
    throw err;
  }
}

export function saveReferralState(dataRoot, state, writeFile = fs.writeFileSync) {
  const { state: statePath } = referralPaths(dataRoot);
  const dir = path.dirname(statePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const body = `${JSON.stringify(normalizeReferralState(state), null, 2)}\n`;
  writeFile(statePath, body, "utf8");
}

export function readReferralConnects(dataRoot) {
  const { connects } = referralPaths(dataRoot);
  try {
    return fs.readFileSync(connects, "utf8");
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      return HEADER_DOC;
    }
    throw err;
  }
}

/**
 * @param {string} content
 */
export function parseReferralConnects(content) {
  const sections = [];
  const lines = String(content || "").split("\n");
  let current = null;

  for (const line of lines) {
    const day = line.match(/^## (\d{4}-\d{2}-\d{2})\s*$/);
    if (day) {
      current = {
        date: day[1],
        focus: "",
        companies: [],
        rows: [],
      };
      sections.push(current);
      continue;
    }
    if (current && line.startsWith("_Focus:")) {
      current.focus = line.replace(/^_Focus:\s*/, "").replace(/_$/g, "").trim();
      continue;
    }
    if (!current || !line.startsWith("|")) continue;
    if (/^\|\s*status/i.test(line)) continue;
    if (/^\|[-|:\s]+\|$/.test(line.replace(/\s/g, ""))) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 8) continue;
    const status = cells[1];
    if (!REFERRAL_STATUSES.includes(status)) continue;
    const row = {
      status,
      name: cells[2],
      title: cells[3],
      company: cells[4],
      linkedin: cells[5],
      trackerNum: cells[6],
      notes: cells[7] || "",
      slug: linkedinProfileKey(cells[5]),
    };
    current.rows.push(row);
  }
  return { sections };
}

export function slugsFromConnects(content) {
  const { sections } = parseReferralConnects(content);
  const slugs = new Set();
  for (const sec of sections) {
    for (const row of sec.rows) {
      if (row.slug) slugs.add(row.slug);
    }
  }
  return slugs;
}

/**
 * Funnel companies for daily rotation — Evaluated ≥ minScore or Applied+.
 *
 * @param {Array<Record<string, unknown>>} apps
 * @param {{ blacklisted?: string[], warmCompanies?: string[], minScore?: number, max?: number }} [opts]
 */
export function buildReferralFunnel(apps, opts = {}) {
  const minScore = Number.isFinite(opts.minScore) ? opts.minScore : 4.0;
  const filtered = (apps || []).filter((app) => {
    const status = String(app.status || "");
    if (SKIP_STATUS.has(status)) return false;
    const fit = scoreNum(app.score);
    if (status === "Evaluated") {
      return fit != null && fit >= minScore;
    }
    if (
      status === "Applied" ||
      status === "Responded" ||
      status === "Assessment" ||
      status === "Interview" ||
      status === "Offer" ||
      status === "Hired" ||
      status === "Speculative"
    ) {
      return true;
    }
    return fit != null && fit >= minScore;
  });
  return buildSuggestions(filtered, {
    blacklisted: opts.blacklisted,
    warmCompanies: opts.warmCompanies,
    max: opts.max ?? 48,
  });
}

/**
 * Rotate through funnel companies — `perDay` employers each calendar day.
 *
 * @param {Array<{ company: string, role?: string, trackerNum?: string|number|null, primaryDomain?: string, domains?: string[] }>} funnel
 * @param {{ companyCursor?: number }} state
 * @param {{ perDay?: number }} [opts]
 */
export function pickDailyCompanies(funnel, state, opts = {}) {
  const perDay = Number.isFinite(opts.perDay) ? opts.perDay : REFERRAL_COMPANIES_PER_DAY;
  const list = funnel || [];
  if (!list.length) {
    return { companies: [], nextCursor: state?.companyCursor || 0 };
  }
  const cursor = Math.max(0, Number(state?.companyCursor) || 0);
  const picked = [];
  for (let i = 0; i < perDay && i < list.length; i++) {
    picked.push(list[(cursor + i) % list.length]);
  }
  const nextCursor = (cursor + picked.length) % list.length;
  return { companies: picked, nextCursor };
}

export function sectionForDate(content, date) {
  const { sections } = parseReferralConnects(content);
  return sections.find((s) => s.date === date) || null;
}

/**
 * Table rows that appear before the first `## YYYY-MM-DD` (legacy append bug).
 *
 * @param {string} content
 */
export function parseOrphanReferralRows(content) {
  const firstSec = String(content || "").search(/^## \d{4}-\d{2}-\d{2}\s*$/m);
  const head = firstSec >= 0 ? content.slice(0, firstSec) : "";
  if (!/\| pending \|/i.test(head)) return [];
  const rows = [];
  for (const line of head.split("\n")) {
    if (!line.startsWith("|")) continue;
    if (/^\|\s*status/i.test(line)) continue;
    if (/^\|[-|:\s]+\|$/.test(line.replace(/\s/g, ""))) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 8) continue;
    const status = cells[1];
    if (!REFERRAL_STATUSES.includes(status)) continue;
    rows.push({
      status,
      name: cells[2],
      title: cells[3],
      company: cells[4],
      linkedin: cells[5],
      trackerNum: cells[6],
      notes: cells[7] || "",
      slug: linkedinProfileKey(cells[5]),
    });
  }
  return rows;
}

/**
 * Drop orphan tables (no ## header), duplicate dated sections, and bad pending peers.
 *
 * @param {string} content
 */
export function compactReferralConnects(content) {
  const { sections } = parseReferralConnects(content);
  const orphans = parseOrphanReferralRows(content);
  const byDate = new Map();
  for (const s of sections) {
    const prev = byDate.get(s.date);
    if (!prev) byDate.set(s.date, { ...s, rows: [...(s.rows || [])] });
    else {
      const bySlug = new Map();
      for (const r of [...prev.rows, ...(s.rows || [])]) {
        const slug = r.slug || linkedinProfileKey(r.linkedin);
        if (slug) bySlug.set(slug, r);
      }
      byDate.set(s.date, { ...prev, rows: [...bySlug.values()] });
    }
  }
  if (orphans.length) {
    const today = todayISO();
    const sec = byDate.get(today) || { date: today, focus: "", rows: [] };
    const bySlug = new Map();
    for (const r of [...sec.rows, ...orphans]) {
      const slug = r.slug || linkedinProfileKey(r.linkedin);
      if (slug) bySlug.set(slug, r);
    }
    byDate.set(today, { ...sec, rows: [...bySlug.values()] });
  }
  if (!byDate.size && !orphans.length) {
    const trimmed = String(content || "").trim();
    return trimmed && /^# Referral Connects/m.test(trimmed) ? `${trimmed.trimEnd()}\n` : HEADER_DOC;
  }
  let out = HEADER_DOC.trim() + "\n\n";
  for (const date of [...byDate.keys()].sort()) {
    const sec = byDate.get(date);
    const kept = (sec.rows || []).filter(
      (r) => r.status !== "pending" || isGoodReferralPeer(r.name, r.title),
    );
    const companies = focusCompaniesForSection([], kept);
    out += `${rebuildDailySection(date, companies, kept, [])}\n`;
  }
  return out.trimEnd() + "\n";
}

export function compactReferralConnectsFile(dataRoot, writeFile = fs.writeFileSync) {
  const { connects } = referralPaths(dataRoot);
  const next = compactReferralConnects(readReferralConnects(dataRoot));
  const dir = path.dirname(connects);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  writeFile(connects, next, "utf8");
  return next;
}

/**
 * @param {Array<{ company: string, trackerNum?: string|number|null, primaryDomain?: string, domains?: string[] }>} companies
 */
/**
 * @param {Array<{ company: string, primaryDomain?: string, domains?: string[], role?: string, trackerNum?: string|number }>} companies
 * @param {{ minPerCompany?: number }} [opts]
 */
export function buildReferralDiscoverPayload(companies, opts = {}) {
  const minPeers = Number.isFinite(opts.minPerCompany)
    ? opts.minPerCompany
    : REFERRAL_PEERS_PER_COMPANY;
  const companyTargets = [];
  for (const c of companies || []) {
    const lane = c.primaryDomain || (c.domains && c.domains[0]) || "fullstack";
    const pack = PEER_TITLE_QUERIES[lane] || PEER_TITLE_QUERIES.fullstack;
    const roleHint = c.role
      ? String(c.role).replace(/\(.*$/s, "").trim().slice(0, 48)
      : "";
    const titleQueries = [
      ...new Set(
        [pack[0], pack[1], "Software Engineer", "Senior Software Engineer", roleHint].filter(
          Boolean,
        ),
      ),
    ].slice(0, 5);
    companyTargets.push({
      company: c.company,
      domain: lane,
      role: c.role,
      trackerNum: c.trackerNum ?? null,
      titleQueries,
      minPeers,
    });
  }
  return {
    companyTargets,
    minPerCompany: minPeers,
    maxPeople: Math.max(companyTargets.length * minPeers * 4, 12),
  };
}

/** Union of funnel cards + companies already present in today's rows. */
export function focusCompaniesForSection(funnelCards, rows) {
  const byKey = new Map();
  for (const c of funnelCards || []) {
    byKey.set(normalizeCompanyKey(c.company), c);
  }
  for (const r of rows || []) {
    const key = normalizeCompanyKey(r.company);
    if (!key || byKey.has(key)) continue;
    byKey.set(key, { company: r.company, trackerNum: r.trackerNum || "" });
  }
  return [...byKey.values()];
}

export function formatFocusLine(companies) {
  const parts = (companies || []).map((c) => {
    const num = c.trackerNum != null && c.trackerNum !== "" ? ` #${c.trackerNum}` : "";
    return `${c.company}${num}`;
  });
  return `_Focus: ${parts.join(" · ")}_`;
}

/**
 * @param {Array<Record<string, unknown>>} people
 * @param {Array<{ company: string, trackerNum?: string|number|null }>} companies
 * @param {string} date
 */
export function formatDailySection(date, companies, people) {
  const companyByNorm = new Map();
  for (const c of companies || []) {
    const key = String(c.company || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    companyByNorm.set(key, c);
  }

  const rows = [];
  for (const p of people || []) {
    const linkedin = String(p.linkedin || "");
    const slug = linkedinProfileKey(linkedin);
    if (!slug) continue;
    const company = String(p.company || "");
    const key = company.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const meta = companyByNorm.get(key);
    rows.push(
      `| pending | ${cell(cleanPeerName(p.name))} | ${cell(cleanPeerTitle(p.title, p.name))} | ${cell(company)} | ${cell(linkedin, 120)} | ${cell(meta?.trackerNum ?? "")} | |`,
    );
  }

  const body = [
    `## ${date}`,
    "",
    formatFocusLine(companies),
    "",
    ROW_HEADER,
    ROW_DIVIDER,
    ...rows,
    "",
  ].join("\n");

  return { body, rowCount: rows.length };
}

/**
 * Merge new discover results into an existing day (dedupe by LinkedIn slug).
 *
 * @param {string} date
 * @param {Array<{ company: string, trackerNum?: string|number|null, primaryDomain?: string, domains?: string[] }>} companies
 * @param {Array<{ name: string, title?: string, company?: string, linkedin?: string, status?: string, trackerNum?: string, notes?: string }>} existingRows
 * @param {Array<Record<string, unknown>>} newPeople
 */
export function rebuildDailySection(date, companies, existingRows, newPeople) {
  const bySlug = new Map();
  for (const r of existingRows || []) {
    const slug = r.slug || linkedinProfileKey(r.linkedin);
    if (slug) bySlug.set(slug, r);
  }
  for (const p of newPeople || []) {
    const slug = linkedinProfileKey(String(p.linkedin || ""));
    if (!slug || bySlug.has(slug)) continue;
    bySlug.set(slug, {
      status: "pending",
      name: String(p.name || slug),
      title: String(p.title || ""),
      company: String(p.company || ""),
      linkedin: String(p.linkedin || ""),
      trackerNum: "",
      notes: String(p.notes || ""),
      slug,
    });
  }

  const companyByNorm = new Map();
  for (const c of companies || []) {
    const key = String(c.company || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    companyByNorm.set(key, c);
  }

  const lines = [
    `## ${date}`,
    "",
    formatFocusLine(companies),
    "",
    ROW_HEADER,
    ROW_DIVIDER,
  ];
  for (const r of bySlug.values()) {
    const company = String(r.company || "");
    const key = company.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const meta = companyByNorm.get(key);
    const tracker = r.trackerNum || meta?.trackerNum || "";
    const name = cleanPeerName(r.name);
    lines.push(
      `| ${r.status || "pending"} | ${cell(name)} | ${cell(cleanPeerTitle(r.title, name))} | ${cell(company)} | ${cell(r.linkedin, 120)} | ${cell(tracker)} | ${cell(r.notes)} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Append or replace today's section in referral-connects.md.
 *
 * @param {string} dataRoot
 * @param {string} date
 * @param {string} sectionBody full ## block including header
 * @param {(path: string, data: string) => void} [writeFile]
 */
export function writeDailySection(dataRoot, date, sectionBody, writeFile = fs.writeFileSync) {
  const { connects } = referralPaths(dataRoot);
  let content = readReferralConnects(dataRoot);
  if (!content.trim()) content = HEADER_DOC;

  const stripRe = new RegExp(
    `\\n## ${date}\\s*[\\s\\S]*?(?=\\n## \\d{4}-\\d{2}-\\d{2}\\s|$)`,
    "gm",
  );
  const block = `\n${sectionBody.trim()}\n`;
  if (stripRe.test(content)) {
    content = content.replace(stripRe, "");
  }
  if (!content.endsWith("\n")) content += "\n";
  content += block;

  const dir = path.dirname(connects);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  writeFile(connects, content, "utf8");
  const compacted = compactReferralConnects(readReferralConnects(dataRoot));
  if (compacted !== content) writeFile(connects, compacted, "utf8");
}

/**
 * Mark a row's status by LinkedIn slug (any dated section).
 */
export function markReferralRow(dataRoot, linkedin, status, note, writeFile = fs.writeFileSync) {
  if (!REFERRAL_STATUSES.includes(status)) {
    throw new Error(`Invalid status: ${status}`);
  }
  const slug = linkedinProfileKey(linkedin);
  if (!slug) throw new Error("Need a LinkedIn profile URL");
  let content = readReferralConnects(dataRoot);
  const lines = content.split("\n");
  let changed = false;
  const out = lines.map((line) => {
    if (!line.startsWith("|")) return line;
    if (/^\|\s*status/i.test(line)) return line;
    if (/^\|[-|:\s]+\|$/.test(line.replace(/\s/g, ""))) return line;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 8) return line;
    if (linkedinProfileKey(cells[5]) !== slug) return line;
    cells[1] = status;
    if (note != null && String(note).trim()) {
      cells[7] = cell(note, 160);
    }
    changed = true;
    return `| ${cells[1]} | ${cells[2]} | ${cells[3]} | ${cells[4]} | ${cells[5]} | ${cells[6]} | ${cells[7]} |`;
  });
  if (!changed) throw new Error("No matching row in referral-connects.md");
  writeFile(referralPaths(dataRoot).connects, out.join("\n"), "utf8");
}

/**
 * LinkedIn search links for manual fallback (same 2nd-degree filter as Suggest).
 *
 * @param {Array<{ company: string, primaryDomain?: string, domains?: string[] }>} companies
 */
export function manualSearchLinks(companies) {
  const links = [];
  for (const c of companies || []) {
    const lane = c.primaryDomain || (c.domains && c.domains[0]) || "fullstack";
    const titles = PEER_TITLE_QUERIES[lane] || PEER_TITLE_QUERIES.fullstack;
    const q = titles[0] || "Software Engineer";
    links.push({
      company: c.company,
      label: q,
      url: peopleSearchUrl(c.company, q, { secondDegree: true }),
    });
  }
  return links;
}

/**
 * @param {string[]} seenSlugs
 * @param {Array<{ linkedin?: string }>} people
 */
export function registerSeenSlugs(seenSlugs, people) {
  const next = new Set(seenSlugs || []);
  for (const p of people || []) {
    const slug = linkedinProfileKey(String(p.linkedin || ""));
    if (slug) next.add(slug);
  }
  return [...next];
}