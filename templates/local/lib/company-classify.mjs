/**
 * Shared company-directory helpers (pull-safe under local/).
 * Taxonomy: company_kind + sap_role — see docs/portal-expansion-plan.md § company directory.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as yaml from 'js-yaml';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const COMPANIES_PATH = join(ROOT, 'data', 'companies.tsv');
export const REGISTRY_PATH = join(ROOT, 'local', 'company-registry.yml');
export const SCAN_HISTORY_PATH = join(ROOT, 'data', 'scan-history.tsv');
export const PIPELINE_PATH = join(ROOT, 'data', 'pipeline.md');

export const HEADER =
  'company_key\tdisplay_name\tcompany_kind\tsap_role\tconfidence\tsources\tfirst_seen\tlast_seen\tsample_titles\tnotes';

export const KINDS = new Set(['product', 'services', 'startup', 'mixed', 'unknown']);
// Only flag that matters for this search: SAP partner / SI.
// Everything else (incl. legacy none / non_sap / sap_vendor / sap_customer) → unknown.
export const SAP_ROLES = new Set(['sap_partner_si', 'unknown']);

/** Keep `sap_partner_si`; map every other legacy value to `unknown`. */
export function normalizeSapRole(raw) {
  const s = String(raw ?? '').trim();
  return s === 'sap_partner_si' ? 'sap_partner_si' : 'unknown';
}
export const CONFIDENCE = new Set(['high', 'medium', 'low']);

/** @param {string} s */
function cell(s) {
  return String(s ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/**
 * Aggregator / anonymous-board placeholders — not real employers for targeting.
 * @param {string} name
 */
export function isJunkEmployerName(name) {
  const n = cell(name);
  if (!n || n === '?' || /^unknown$/i.test(n)) return true;
  if (/^\?\s*(\(|via\b)/i.test(n)) return true;
  if (n.startsWith('?') && /\bvia\s+/i.test(n)) return true;
  return false;
}

/** @param {string} name */
export async function companyKey(name) {
  const { normalizeCompany } = await import(pathToFileURL(join(ROOT, 'tracker-utils.mjs')).href);
  return normalizeCompany(name) || cell(name).toLowerCase();
}

/**
 * @typedef {{ name: string, aliases: string[], company_kind: string, sap_role: string, notes?: string }} RegistryEntry
 */

/** @returns {Promise<{ byAlias: Map<string, RegistryEntry>, entries: RegistryEntry[] }>} */
export async function loadRegistry(registryPath = REGISTRY_PATH) {
  /** @type {Map<string, RegistryEntry>} */
  const byAlias = new Map();
  /** @type {RegistryEntry[]} */
  const entries = [];
  if (!existsSync(registryPath)) return { byAlias, entries };

  const doc = yaml.load(readFileSync(registryPath, 'utf8')) || {};
  const list = Array.isArray(doc.companies) ? doc.companies : [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) continue;
    const kind = KINDS.has(raw.company_kind) ? raw.company_kind : 'unknown';
    const sap = normalizeSapRole(raw.sap_role);
    const aliasesRaw = Array.isArray(raw.aliases) ? raw.aliases : [];
    const aliases = [];
    for (const a of aliasesRaw) {
      if (typeof a === 'string' && a.trim()) aliases.push(await companyKey(a));
    }
    const selfKey = await companyKey(name);
    if (!aliases.includes(selfKey)) aliases.unshift(selfKey);
    /** @type {RegistryEntry} */
    const entry = {
      name,
      aliases,
      company_kind: kind,
      sap_role: sap,
      notes: typeof raw.notes === 'string' ? raw.notes.trim() : '',
    };
    entries.push(entry);
    for (const a of aliases) {
      if (a && !byAlias.has(a)) byAlias.set(a, entry);
    }
  }
  return { byAlias, entries };
}

const SERVICES_RE =
  /\b(consultancy|consulting|consultants|solutions|staffing|outsourcing|services\b|infotech\b|technologies\s+pvt|systems\s+pvt|software\s+pvt|pvt\.?\s*ltd|private\s+limited|infosystems|it\s+services|softwares?\b|technosoft|techbee|globalservices|indus\s+tech|systems\s+india|enterprises\s+pvt)\b/i;
const PRODUCT_RE =
  /\b(inc\.?|corp\.?|corporation|laboratories|thermo\s+fisher|scientific|healthcare|pharma|biotech|ventures|software\s+inc|\.io\b|saas|platform)\b/i;
const STARTUP_TITLE_RE = /\b(founding|founders?\b|co-?founder)/i;
const STARTUP_NAME_RE = /\bstartup\b/i;
const STARTUP_SOURCES = new Set([
  'topstartups',
  'a16z-speedrun-talent',
  'a16z speedrun talent',
  'hacker news who is hiring',
  'hackernews',
  'yc',
  'wellfound',
  'peerlist',
]);

/**
 * Classify one company sighting. Never sets sap_partner_si automatically.
 * @param {{ displayName: string, titles?: string[], sources?: string[] }} sighting
 * @param {Map<string, RegistryEntry>} byAlias
 */
/**
 * Name/title-only pass for rows still unknown after registry (e.g. existing TSV rows).
 * @param {{ display_name: string, sample_titles?: string, sources?: string, company_kind: string }} row
 */
export function upgradeUnknownHeuristics(row) {
  if (row.company_kind !== 'unknown') return row;
  const titles = String(row.sample_titles || '')
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean);
  const sources = String(row.sources || '')
    .split('|')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const blob = `${row.display_name} ${titles.join(' ')}`;
  let company_kind = 'unknown';
  let confidence = 'low';
  let notes = '';

  const startupSrc = sources.some((s) => STARTUP_SOURCES.has(s) || /speedrun|topstartups|yc|wellfound|peerlist/.test(s));
  const foundingTitle = titles.some((t) => STARTUP_TITLE_RE.test(t));
  if (startupSrc || foundingTitle || STARTUP_NAME_RE.test(blob)) {
    company_kind = 'startup';
    confidence = 'medium';
    notes = 'heuristic: name/titles';
  } else if (SERVICES_RE.test(blob)) {
    company_kind = 'services';
    confidence = 'medium';
    notes = 'heuristic: name/titles';
  } else if (PRODUCT_RE.test(blob)) {
    company_kind = 'product';
    confidence = 'medium';
    notes = 'heuristic: name/titles';
  }
  if (company_kind === 'unknown') return row;
  return { ...row, company_kind, confidence, notes: row.notes || notes };
}

export async function classifyCompany(sighting, byAlias) {
  const key = await companyKey(sighting.displayName);
  const titles = (sighting.titles || []).map((t) => String(t || ''));
  const sources = (sighting.sources || []).map((s) => String(s || '').toLowerCase().trim());
  const blob = `${sighting.displayName} ${titles.join(' ')}`;

  const reg = byAlias.get(key);
  if (reg) {
    const canonicalKey = reg.aliases[0] || key;
    return {
      company_key: canonicalKey,
      display_name: reg.name,
      company_kind: reg.company_kind,
      sap_role: reg.sap_role,
      confidence: 'high',
      notes: reg.notes || '',
    };
  }

  // Fuzzy: registry alias contained in key or key starts with alias (min length 4)
  for (const [alias, entry] of byAlias) {
    if (alias.length < 4) continue;
    if (key === alias || key.startsWith(`${alias} `) || key.endsWith(` ${alias}`) || key.includes(` ${alias} `)) {
      const canonicalKey = entry.aliases[0] || alias;
      return {
        company_key: canonicalKey,
        display_name: entry.name,
        company_kind: entry.company_kind,
        sap_role: entry.sap_role,
        confidence: 'high',
        notes: entry.notes || '',
      };
    }
  }

  let company_kind = 'unknown';
  let confidence = 'low';
  let notes = '';

  const startupSrc = sources.some((s) => STARTUP_SOURCES.has(s) || /speedrun|topstartups|yc|wellfound|peerlist/.test(s));
  const foundingTitle = titles.some((t) => STARTUP_TITLE_RE.test(t));
  if (startupSrc || foundingTitle || STARTUP_NAME_RE.test(blob)) {
    company_kind = 'startup';
    confidence = 'medium';
    notes = foundingTitle ? 'heuristic: founding title' : 'heuristic: startup-leaning source';
  } else if (SERVICES_RE.test(blob)) {
    company_kind = 'services';
    confidence = 'medium';
    notes = 'heuristic: services/consulting markers in name/title';
  } else if (PRODUCT_RE.test(blob)) {
    company_kind = 'product';
    confidence = 'medium';
    notes = 'heuristic: product / enterprise markers in name/title';
  }

  return {
    company_key: key,
    display_name: cell(sighting.displayName),
    company_kind,
    sap_role: 'unknown', // never auto sap_partner_si without registry
    confidence,
    notes,
  };
}

/**
 * @typedef {{
 *   company_key: string,
 *   display_name: string,
 *   company_kind: string,
 *   sap_role: string,
 *   confidence: string,
 *   sources: string,
 *   first_seen: string,
 *   last_seen: string,
 *   sample_titles: string,
 *   notes: string,
 * }} CompanyRow
 */

/** @returns {Map<string, CompanyRow>} */
export function readCompaniesTsv(path = COMPANIES_PATH) {
  /** @type {Map<string, CompanyRow>} */
  const map = new Map();
  if (!existsSync(path)) return map;
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim() || line.startsWith('#') || line.startsWith('company_key\t')) continue;
    const cols = line.split('\t');
    if (cols.length < 4) continue;
    const row = {
      company_key: cols[0] || '',
      display_name: cols[1] || '',
      company_kind: cols[2] || 'unknown',
      sap_role: normalizeSapRole(cols[3] || 'unknown'),
      confidence: cols[4] || 'low',
      sources: cols[5] || '',
      first_seen: cols[6] || '',
      last_seen: cols[7] || '',
      sample_titles: cols[8] || '',
      notes: cols[9] || '',
    };
    if (row.company_key) map.set(row.company_key, row);
  }
  return map;
}

/** @param {Map<string, CompanyRow>} map */
export function writeCompaniesTsv(map, path = COMPANIES_PATH) {
  mkdirSync(dirname(path), { recursive: true });
  const rows = [...map.values()].sort((a, b) => a.display_name.localeCompare(b.display_name));
  const body = rows
    .map((r) =>
      [
        cell(r.company_key),
        cell(r.display_name),
        cell(r.company_kind),
        cell(r.sap_role),
        cell(r.confidence),
        cell(r.sources),
        cell(r.first_seen),
        cell(r.last_seen),
        cell(r.sample_titles),
        cell(r.notes),
      ].join('\t'),
    )
    .join('\n');
  writeFileSync(path, `${HEADER}\n${body}${body ? '\n' : ''}`, 'utf8');
}

/**
 * Collect sightings from scan-history + pipeline.
 * @returns {Promise<Map<string, { displayName: string, titles: Set<string>, sources: Set<string>, dates: string[] }>>}
 */
export async function collectSightings({
  scanHistoryPath = SCAN_HISTORY_PATH,
  pipelinePath = PIPELINE_PATH,
} = {}) {
  /** @type {Map<string, { displayName: string, titles: Set<string>, sources: Set<string>, dates: string[] }>} */
  const byKey = new Map();

  const add = async (company, title, source, date) => {
    const name = cell(company);
    if (!name || isJunkEmployerName(name)) return;
    const key = await companyKey(name);
    if (!key) return;
    let row = byKey.get(key);
    if (!row) {
      row = { displayName: name, titles: new Set(), sources: new Set(), dates: [] };
      byKey.set(key, row);
    }
    // Prefer longer / cleaner display name
    if (name.length > row.displayName.length) row.displayName = name;
    if (title) row.titles.add(cell(title));
    if (source) row.sources.add(String(source).toLowerCase().trim());
    if (date && /^\d{4}-\d{2}-\d{2}/.test(date)) row.dates.push(date.slice(0, 10));
  };

  if (existsSync(scanHistoryPath)) {
    const lines = readFileSync(scanHistoryPath, 'utf8').split(/\r?\n/).slice(1);
    for (const line of lines) {
      if (!line.trim()) continue;
      const cols = line.split('\t');
      // url, first_seen, portal, title, company, status, ...
      const firstSeen = cols[1] || '';
      const portal = cols[2] || '';
      const title = cols[3] || '';
      const company = cols[4] || '';
      await add(company, title, portal, firstSeen);
    }
  }

  if (existsSync(pipelinePath)) {
    const text = readFileSync(pipelinePath, 'utf8');
    const today = new Date().toISOString().slice(0, 10);
    for (const rawLine of text.split(/\r?\n/)) {
      const lineMatch = rawLine.match(/^- \[[ x]\]\s+(.*)$/);
      if (!lineMatch) continue;
      const fields = lineMatch[1].split('|').map((s) => s.trim());
      // Pending lines start with the URL; processed lines carry a leading
      // "#NNN"/"#--" report-number field before it — locate the URL itself
      // (allowing a leading "~~" strikethrough for expired-posting entries)
      // rather than assuming a fixed position, so both shapes parse correctly.
      const urlIdx = fields.findIndex((f) => /^~*https?:\/\//i.test(f));
      if (urlIdx === -1) continue;
      const company = fields[urlIdx + 1];
      const title = fields[urlIdx + 2];
      // "- [x] #-- | url | skipped (...)" carries no company/role at all — skip it.
      if (!company || /^skipped\b/i.test(company)) continue;
      const rest = fields.slice(urlIdx + 3).join(' ');
      let source = 'pipeline';
      const note = rest.match(/note:\s*([^\s|]+)/i);
      if (note) source = note[1].replace(/^india:/i, '').toLowerCase();
      await add(company, title, source, today);
    }
  }

  return byKey;
}

/** Merge title samples (max 5, pipe-separated). */
export function mergeTitles(existing, incoming, max = 5) {
  const set = new Set(
    String(existing || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  for (const t of incoming) {
    const c = cell(t);
    if (c) set.add(c);
  }
  return [...set].slice(0, max).join('|');
}

/** Merge sources pipe-separated unique. */
export function mergeSources(existing, incoming) {
  const set = new Set(
    String(existing || '')
      .split('|')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  for (const s of incoming) {
    const c = String(s || '')
      .trim()
      .toLowerCase();
    if (c) set.add(c);
  }
  return [...set].sort().join('|');
}

/**
 * Prefer higher confidence / registry sap_role when upgrading.
 * @param {CompanyRow} prev
 * @param {CompanyRow} next
 */
export function mergeRows(prev, next) {
  const confRank = { high: 3, medium: 2, low: 1 };
  const prevC = confRank[prev.confidence] || 0;
  const nextC = confRank[next.confidence] || 0;
  const useNextClass = nextC > prevC || (nextC === prevC && next.company_kind !== 'unknown' && prev.company_kind === 'unknown');

  return {
    company_key: prev.company_key || next.company_key,
    display_name: next.display_name.length >= prev.display_name.length ? next.display_name : prev.display_name,
    company_kind: useNextClass ? next.company_kind : prev.company_kind,
    sap_role: (() => {
      // Once marked sap_partner_si (registry/manual), keep it unless next is also partner
      const prevSap = normalizeSapRole(prev.sap_role);
      const nextSap = normalizeSapRole(next.sap_role);
      if (prevSap === 'sap_partner_si' || nextSap === 'sap_partner_si') return 'sap_partner_si';
      return 'unknown';
    })(),
    confidence: useNextClass ? next.confidence : prev.confidence,
    sources: mergeSources(prev.sources, String(next.sources || '').split('|')),
    first_seen: prev.first_seen && prev.first_seen <= next.first_seen ? prev.first_seen : next.first_seen,
    last_seen: prev.last_seen >= next.last_seen ? prev.last_seen : next.last_seen,
    sample_titles: mergeTitles(prev.sample_titles, String(next.sample_titles || '').split('|')),
    notes: next.notes && next.confidence === 'high' ? next.notes : prev.notes || next.notes,
  };
}
