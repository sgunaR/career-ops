/**
 * Read-only summary of local/india-scan/config.yml for the /local/india UI.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadYaml } from "./core/yaml-document.mjs";
import { INDIA_SCRAPE_PORTALS } from "./scrape-market-stats.mjs";

const LOCATION_KEYS = [
  "linkedin_locations",
  "naukri_location",
  "foundit_city",
  "hirist_location",
  "indeed_location",
  "instahyre_location",
  "cutshort_location",
];

/** @param {unknown} raw */
function normalizeConfigBoards(raw) {
  const list = Array.isArray(raw) ? raw.map((b) => String(b).trim().toLowerCase()).filter(Boolean) : [];
  return list.filter((b) => b !== "wellfound" && INDIA_SCRAPE_PORTALS.includes(b));
}

export function readIndiaScanConfigSummary(root) {
  const path = join(root, "local/india-scan/config.yml");
  if (!existsSync(path)) {
    return { ok: false, path, error: "config.yml missing — run India bootstrap" };
  }
  let raw;
  try {
    raw = loadYaml(readFileSync(path, "utf8")) || {};
  } catch (e) {
    return { ok: false, path, error: e instanceof Error ? e.message : "Invalid YAML" };
  }

  const locations = {};
  for (const key of LOCATION_KEYS) {
    if (raw[key] != null && raw[key] !== "") locations[key] = raw[key];
  }
  const maxRaw = raw.max_new_offers;
  let maxNewOffers = null;
  if (maxRaw != null && maxRaw !== "") {
    const n = Number(maxRaw);
    maxNewOffers = Number.isFinite(n) && n > 0 ? n : null;
  }

  const boards = normalizeConfigBoards(raw.boards);
  const cutshortMode = String(raw.cutshort_scrape_mode || "keywords");
  const hiristMode = String(raw.hirist_scrape_mode || "keywords");
  const peerlistMode = String(raw.peerlist_scrape_mode || "keywords");

  return {
    ok: true,
    path,
    boards,
    implementedBoardCount: INDIA_SCRAPE_PORTALS.length,
    keywordCount: Array.isArray(raw.keywords) ? raw.keywords.length : 0,
    maxPages: Number(raw.max_pages) > 0 ? Number(raw.max_pages) : null,
    maxNewOffers,
    maxNewOffersRaw: maxRaw ?? null,
    peerlistIndiaOnly: raw.peerlist_india_only !== false,
    scrapeModes: {
      cutshort: cutshortMode,
      hirist: hiristMode,
      peerlist: peerlistMode,
    },
    categoryFeeds: {
      hiristCategories: Array.isArray(raw.hirist_categories) ? raw.hirist_categories.length : 0,
      peerlistRoles: Array.isArray(raw.peerlist_categories) ? raw.peerlist_categories.length : 0,
      cutshortLazyScrollRounds:
        Number(raw.cutshort_lazy_scroll_max_rounds) > 0
          ? Number(raw.cutshort_lazy_scroll_max_rounds)
          : null,
    },
    hiristPostingDays: Number(raw.hirist_posting_days) > 0 ? Number(raw.hirist_posting_days) : null,
    locations,
    headless: Boolean(raw.headless),
    maxPagesHint:
      "URL pagination: naukri, linkedin, foundit, indeed, instahyre, hirist & peerlist category modes. " +
      "Cutshort profile-tags uses lazy-scroll rounds in config, not --max-pages.",
  };
}