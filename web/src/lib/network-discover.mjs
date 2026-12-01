/**
 * Live peer discovery for Network → Suggest.
 *
 * LinkedIn does not allow third-party scraping of "People you can connect with".
 * career-ops therefore discovers public LinkedIn /in/ profile URLs via web search
 * (same model as contacto), never by logging into LinkedIn or parsing their UI.
 *
 * Results are ephemeral unless the user saves a prospect to data/network.md.
 */

import { linkedinPhotoUrl } from "./linkedin-connections.mjs";
import {
  connectionNurtureRank,
  linkedinProfileKey,
  DOMAIN_LABELS,
  PEER_TITLE_QUERIES,
} from "./network-suggest.mjs";

const DDG_HTML = "https://html.duckduckgo.com/html/";
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_PEOPLE = 18;
const DEFAULT_MAX_COMPANIES = 4;
const DEFAULT_QUERIES_PER_COMPANY = 1;

/** Unwrap DuckDuckGo /l/?uddg= redirects. */
export function resolveSearchHref(href) {
  try {
    const u = new URL(href, "https://duckduckgo.com");
    const isDdg =
      u.hostname === "duckduckgo.com" || u.hostname.endsWith(".duckduckgo.com");
    if (isDdg && u.pathname === "/l/") {
      const target = u.searchParams.get("uddg");
      if (target) return target;
    }
  } catch {
    /* keep raw */
  }
  return href;
}

/**
 * Pull LinkedIn profile hits from DuckDuckGo HTML.
 * @param {string} html
 * @returns {Array<{ url: string, title: string, snippet: string }>}
 */
export function parseDdgLinkedInPeople(html) {
  const out = [];
  const seen = new Set();
  const re =
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td)>)?/gi;

  let m;
  while ((m = re.exec(html))) {
    const href = resolveSearchHref(decodeHtml(m[1]));
    const title = stripTags(m[2]).trim();
    const snippet = stripTags(m[3] || "").trim();
    let url;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) continue;
    if (!/\/in\//i.test(url.pathname)) continue;
    // Skip company pages / school / jobs masquerading in path.
    if (/\/(jobs|company|school|showcase)\//i.test(url.pathname)) continue;

    const clean = `https://www.linkedin.com${url.pathname.replace(/\/$/, "")}`;
    const key = linkedinProfileKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ url: clean, title, snippet });
  }

  // Fallback: any linkedin.com/in/ URL in the page (DDG markup drifts).
  if (out.length === 0) {
    const loose = html.matchAll(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+/gi);
    for (const hit of loose) {
      const clean = hit[0].replace(/\/$/, "");
      const key = linkedinProfileKey(clean);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ url: clean, title: "", snippet: "" });
    }
  }

  return out;
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\+/g, " ");
}

function stripTags(s) {
  return decodeHtml(String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
}

/**
 * Guess display name + headline from a LinkedIn search-result title.
 * Typical: "Jane Doe - SAP CPI Consultant - Acme | LinkedIn"
 */
export function splitLinkedInResultTitle(title) {
  const raw = String(title || "")
    .replace(/\s*\|\s*LinkedIn\s*$/i, "")
    .trim();
  if (!raw) return { name: "", headline: "", companyHint: "" };
  const parts = raw.split(/\s[-–—|]\s/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) return { name: parts[0], headline: "", companyHint: "" };
  return {
    name: parts[0],
    headline: parts[1] || "",
    companyHint: parts[2] || "",
  };
}

export function buildPeerSearchQuery(company, domain, titleOverride) {
  const titles = PEER_TITLE_QUERIES[domain] || PEER_TITLE_QUERIES.fullstack;
  const title = titleOverride || titles[0] || "Software Engineer";
  // site: limits to profiles; quoted company reduces random hits.
  return `site:linkedin.com/in "${company}" "${title}"`;
}

/**
 * @param {string} query
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [opts]
 */
export async function fetchDdgHtml(query, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `${DDG_HTML}?q=${encodeURIComponent(query)}`;
    const res = await fetchImpl(url, {
      method: "GET",
      signal: ctrl.signal,
      headers: {
        Accept: "text/html",
        "User-Agent":
          "career-ops-network/1.0 (+https://github.com/santifer/career-ops; peer discovery via public web search)",
      },
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`search HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function envKey(...names) {
  for (const n of names) {
    const v = String(process.env[n] || "").trim();
    if (v && !/^your_|paste-your|sk-or-v1-paste/i.test(v)) return v;
  }
  return "";
}

/** Which live search providers are configured (never LinkedIn login). */
export function liveSearchProviders() {
  const brave = Boolean(envKey("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY"));
  const serp = Boolean(envKey("SERPAPI_KEY", "SERP_API_KEY"));
  return {
    brave,
    serpapi: serp,
    duckduckgo: true,
    configured: brave || serp,
  };
}

/**
 * Search public web for LinkedIn /in/ hits.
 * Prefers Brave → SerpAPI → DuckDuckGo HTML (often blocked from datacenters).
 *
 * @returns {Promise<{ provider: string, hits: Array<{ url: string, title: string, snippet: string }> }>}
 */
export async function searchLinkedInPeople(query, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const providers = [];

  const braveKey = envKey("BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY");
  if (braveKey) {
    providers.push(async () => {
      const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=10`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(url, {
          signal: ctrl.signal,
          headers: {
            Accept: "application/json",
            "X-Subscription-Token": braveKey,
          },
        });
        if (!res.ok) throw new Error(`brave HTTP ${res.status}`);
        const json = await res.json();
        const hits = [];
        for (const r of json.web?.results || []) {
          const href = String(r.url || "");
          if (!/linkedin\.com\/in\//i.test(href)) continue;
          hits.push({
            url: href.split("?")[0].replace(/\/$/, ""),
            title: String(r.title || ""),
            snippet: String(r.description || ""),
          });
        }
        return { provider: "brave", hits };
      } finally {
        clearTimeout(timer);
      }
    });
  }

  const serpKey = envKey("SERPAPI_KEY", "SERP_API_KEY");
  if (serpKey) {
    providers.push(async () => {
      const url =
        `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(query)}` +
        `&api_key=${encodeURIComponent(serpKey)}&num=10`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`serpapi HTTP ${res.status}`);
        const json = await res.json();
        const hits = [];
        for (const r of json.organic_results || []) {
          const href = String(r.link || "");
          if (!/linkedin\.com\/in\//i.test(href)) continue;
          hits.push({
            url: href.split("?")[0].replace(/\/$/, ""),
            title: String(r.title || ""),
            snippet: String(r.snippet || ""),
          });
        }
        return { provider: "serpapi", hits };
      } finally {
        clearTimeout(timer);
      }
    });
  }

  // Always keep DDG as last-resort (often 403 from cloud/datacenter IPs).
  providers.push(async () => {
    const html = await fetchDdgHtml(query, { fetchImpl, timeoutMs });
    return { provider: "duckduckgo", hits: parseDdgLinkedInPeople(html) };
  });

  const errors = [];
  for (const run of providers) {
    try {
      const out = await run();
      if (out.hits.length > 0) return out;
      errors.push({ provider: out.provider, error: "no linkedin /in/ hits" });
    } catch (err) {
      errors.push({
        provider: "search",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const err = new Error(
    errors.map((e) => e.error).join("; ") || "live search failed",
  );
  err.details = errors;
  throw err;
}

/**
 * Enrich pasted LinkedIn profile URLs with live photo URLs + parsed names.
 * Used when web search isn’t keyed yet, or to import people you just opened on LinkedIn.
 *
 * @param {string|string[]} raw
 * @param {{ connectedLinkedinKeys?: Set<string>|string[], companyHint?: string, domain?: string }} [opts]
 */
export function enrichPastedLinkedInUrls(raw, opts = {}) {
  const text = Array.isArray(raw) ? raw.join("\n") : String(raw || "");
  const connectedLi = new Set(
    [...(opts.connectedLinkedinKeys || [])].map((k) => String(k).toLowerCase()).filter(Boolean),
  );
  const fetchedAt = new Date().toISOString();
  const lane = opts.domain && opts.domain !== "all" ? opts.domain : "sap";
  const people = [];
  const seen = new Set();
  const re = /https?:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?/gi;
  for (const match of text.matchAll(re)) {
    const url = match[0].replace(/\/$/, "");
    const key = linkedinProfileKey(url);
    if (!key || seen.has(key) || connectedLi.has(key)) continue;
    seen.add(key);
    const name = key
      .split("-")
      .filter((p) => !/^\d+$/.test(p))
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ")
      .trim() || key;
    people.push({
      name,
      company: opts.companyHint || "",
      title: `${DOMAIN_LABELS[lane] || lane} peer (pasted)`,
      linkedin: `https://www.linkedin.com/in/${key}`,
      photoUrl: linkedinPhotoUrl(url),
      domain: lane,
      domains: [lane],
      seniority: "unknown",
      source: "live-paste",
      fetchedAt,
      why: "Pasted from LinkedIn — not in your Connections. Photo looked up live. Save only if you want it on the board.",
      score: 70,
    });
  }
  return { ok: true, source: "live-paste", fetchedAt, people };
}

/**
 * Live-discover Junior→Senior peers at funnel companies (not already connected).
 *
 * @param {{
 *   companies: Array<{ company: string, primaryDomain?: string, domains?: string[], role?: string }>,
 *   domain?: string|null,
 *   connectedLinkedinKeys?: Set<string>|string[],
 *   connectedKeys?: Set<string>|string[],
 *   maxPeople?: number,
 *   maxCompanies?: number,
 *   queriesPerCompany?: number,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number,
 * }} opts
 */
export async function discoverConnectablePeople(opts = {}) {
  const domain = opts.domain && opts.domain !== "all" ? opts.domain : null;
  const maxPeople = opts.maxPeople ?? DEFAULT_MAX_PEOPLE;
  const maxCompanies = opts.maxCompanies ?? DEFAULT_MAX_COMPANIES;
  const queriesPerCompany = opts.queriesPerCompany ?? DEFAULT_QUERIES_PER_COMPANY;
  const connectedLi = new Set(
    [...(opts.connectedLinkedinKeys || [])].map((k) => String(k).toLowerCase()).filter(Boolean),
  );
  const connectedKeys = new Set(
    [...(opts.connectedKeys || [])].map((k) => String(k).toLowerCase()),
  );

  let companies = [...(opts.companies || [])];
  if (domain) {
    companies = companies.filter(
      (c) =>
        c.primaryDomain === domain ||
        (Array.isArray(c.domains) && c.domains.includes(domain)),
    );
  }
  companies = companies.slice(0, maxCompanies);

  const fetchedAt = new Date().toISOString();
  const people = [];
  const queries = [];
  const errors = [];
  const providers = liveSearchProviders();
  let usedProvider = null;

  for (const c of companies) {
    if (people.length >= maxPeople) break;
    const lane = domain || c.primaryDomain || (c.domains && c.domains[0]) || "sap";
    const titlePack = PEER_TITLE_QUERIES[lane] || PEER_TITLE_QUERIES.fullstack;
    const companyQueries = titlePack
      .slice(0, queriesPerCompany)
      .map((t) => buildPeerSearchQuery(c.company, lane, t));

    for (const query of companyQueries) {
      if (people.length >= maxPeople) break;
      queries.push({ company: c.company, domain: lane, query });
      let hits;
      try {
        const searched = await searchLinkedInPeople(query, {
          fetchImpl: opts.fetchImpl,
          timeoutMs: opts.timeoutMs,
        });
        hits = searched.hits;
        usedProvider = searched.provider;
      } catch (err) {
        errors.push({
          company: c.company,
          query,
          error: err instanceof Error ? err.message : String(err),
          details: err?.details,
        });
        continue;
      }

      for (const hit of hits) {
        if (people.length >= maxPeople) break;
        const key = linkedinProfileKey(hit.url);
        if (!key || connectedLi.has(key)) continue;

        const parsed = splitLinkedInResultTitle(hit.title);
        const name = parsed.name || key.replace(/-/g, " ");
        const headline = parsed.headline || hit.snippet.slice(0, 120);
        const companyHint = parsed.companyHint || c.company;
        const nameKey = `${name}\0${companyHint}`.toLowerCase();
        if (connectedKeys.has(nameKey)) continue;

        const nurture = connectionNurtureRank(headline || hit.title);
        if (nurture.seniority === "exec") continue;
        if (domain && nurture.domain !== domain && !(nurture.domains || []).includes(domain)) {
          if (!new RegExp(c.company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(hit.title + hit.snippet)) {
            continue;
          }
        }

        people.push({
          name,
          company: companyHint || c.company,
          title: headline || `${DOMAIN_LABELS[lane] || lane} peer`,
          linkedin: hit.url.startsWith("http") ? hit.url.split("?")[0].replace(/\/$/, "") : `https://www.linkedin.com/in/${key}`,
          photoUrl: linkedinPhotoUrl(hit.url),
          domain: nurture.domain !== "other" ? nurture.domain : lane,
          domains: nurture.domains?.length ? nurture.domains : [lane],
          seniority: nurture.seniority,
          nurture,
          source: "live-websearch",
          provider: usedProvider,
          fetchedAt,
          query,
          why: `Live find at ${c.company} · ${DOMAIN_LABELS[lane] || lane} · not in your Connections — open profile and connect yourself.`,
          score: (nurture.rank || 50) + (lane === "sap" ? 20 : 8),
        });
      }
    }
  }

  // Dedupe by linkedin key, keep highest score.
  const byKey = new Map();
  for (const p of people) {
    const k = linkedinProfileKey(p.linkedin);
    const prev = byKey.get(k);
    if (!prev || (p.score || 0) > (prev.score || 0)) byKey.set(k, p);
  }

  const sorted = [...byKey.values()]
    .sort((a, b) => (b.score || 0) - (a.score || 0) || String(a.name).localeCompare(String(b.name)))
    .slice(0, maxPeople);

  const needsApiKey = sorted.length === 0 && !providers.configured;

  return {
    ok: true,
    source: "live-websearch",
    provider: usedProvider,
    providers,
    needsApiKey,
    fetchedAt,
    note: needsApiKey
      ? "Live people search needs a free Brave Search API key (BRAVE_API_KEY in .env) or SERPAPI_KEY. LinkedIn blocks scrapers — we only use public web search APIs. Or paste LinkedIn profile URLs below; photos are fetched live and you can Save prospect."
      : "Public web search for LinkedIn profile URLs (not LinkedIn login/API). We never scrape LinkedIn’s UI or send invites. Save a prospect only if you want it on your board.",
    queries,
    errors,
    people: sorted,
  };
}
