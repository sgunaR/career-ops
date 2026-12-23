/**
 * Levels.fyi registry vs what portals.yml + discover batch actually scan.
 * Server-only (reads repo seeds + portals.yml).
 */
import fs from "node:fs";
import path from "node:path";
import { loadYaml } from "./core/yaml-document.mjs";

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function countEnabled(entries) {
  if (!Array.isArray(entries)) return { total: 0, enabled: 0 };
  let enabled = 0;
  for (const e of entries) {
    if (e && e.enabled !== false) enabled++;
  }
  return { total: entries.length, enabled };
}

function loadExtraEntries(root, spec) {
  if (!spec || typeof spec !== "string") return { path: null, entries: [], enabled: 0, total: 0 };
  const rel = spec.trim();
  if (!rel) return { path: null, entries: [], enabled: 0, total: 0 };
  const candidates = [path.join(root, rel), path.isAbsolute(rel) ? rel : null].filter(Boolean);
  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) return { path: rel, entries: [], enabled: 0, total: 0, missing: true };
  const raw = fs.readFileSync(file, "utf8");
  let entries = [];
  if (file.endsWith(".json")) {
    const parsed = JSON.parse(raw);
    entries = Array.isArray(parsed) ? parsed : (parsed?.entries ?? parsed?.tracked_companies ?? []);
  } else {
    const parsed = loadYaml(raw);
    entries = Array.isArray(parsed) ? parsed : (parsed?.tracked_companies ?? []);
  }
  const { total, enabled } = countEnabled(entries);
  return { path: rel, file, entries, total, enabled };
}

function levelsSeedCount(root) {
  const tsv = path.join(root, "seeds", "levels-fyi", "companies-full.tsv");
  try {
    const lines = fs.readFileSync(tsv, "utf8").split("\n").filter((l) => l.trim());
    return Math.max(0, lines.length - 1);
  } catch {
    return null;
  }
}

function discoverFileSummary(root, rel) {
  const file = path.join(root, rel);
  const doc = readJson(file);
  if (!doc) return null;
  const entries = Array.isArray(doc.entries) ? doc.entries : [];
  const { total, enabled } = countEnabled(entries);
  return {
    path: rel,
    count: doc.count ?? total,
    enabled,
    total,
    builtAt: doc.builtAt ?? null,
    lastRun: doc.lastRun ?? null,
  };
}

/**
 * @param {string} root career-ops repo root
 */
export function getAtsCoverage(root) {
  const levelsRegistry = levelsSeedCount(root);
  const seedDir = path.join(root, "seeds", "levels-fyi");
  const batchState = readJson(path.join(seedDir, "discover-batch-state.json"));

  let portals = {};
  let inlineTracked = { total: 0, enabled: 0 };
  let inlineBoards = { total: 0, enabled: 0 };
  let extraSpec = null;
  let extraActive = false;

  const portalsPath = path.join(root, "portals.yml");
  if (fs.existsSync(portalsPath)) {
    portals = loadYaml(fs.readFileSync(portalsPath, "utf8")) || {};
    inlineTracked = countEnabled(portals.tracked_companies);
    inlineBoards = countEnabled(portals.job_boards);
    extraSpec = portals.tracked_companies_extra ?? null;
    extraActive = Boolean(extraSpec && String(extraSpec).trim() && !String(extraSpec).trim().startsWith("#"));
  }

  const extra = extraActive
    ? { ...loadExtraEntries(root, String(extraSpec).trim()), configured: true }
    : { path: extraSpec, entries: [], enabled: 0, total: 0, configured: false };

  const discoveredMain = discoverFileSummary(root, "seeds/levels-fyi/discovered-tracked-companies.json");
  const discoveredHyd = discoverFileSummary(root, "seeds/levels-fyi/discovered-hyderabad-tracked-companies.json");

  const scanEnabledBoards =
    inlineTracked.enabled + inlineBoards.enabled + (extraActive ? extra.enabled : 0);

  return {
    levelsRegistry,
    discoverBatch: batchState
      ? {
          offset: batchState.offset ?? 0,
          totalProbed: batchState.totalProbed ?? 0,
          totalResolved: batchState.totalResolved ?? 0,
          batches: batchState.batches ?? 0,
          lastBatch: batchState.lastBatch ?? null,
        }
      : null,
    discovered: {
      fullList: discoveredMain,
      hyderabad: discoveredHyd,
    },
    portalsYaml: {
      trackedCompanies: inlineTracked,
      jobBoards: inlineBoards,
      /** Entries health audit + verify-portals sweep today (inline YAML only). */
      healthProbeCount: inlineTracked.enabled + inlineBoards.enabled,
      trackedCompaniesExtra: extraActive
        ? {
            path: extra.path,
            file: extra.file ?? null,
            missing: extra.missing === true,
            total: extra.total,
            enabled: extra.enabled,
          }
        : {
            path: typeof extraSpec === "string" ? extraSpec : null,
            configured: false,
            total: 0,
            enabled: 0,
          },
    },
    /** Boards npm run scan can hit when extra is wired in portals.yml. */
    scanEnabledBoards,
  };
}