import { careerOpsRoot } from "@/lib/career-ops";
import { loadNetworkIntel } from "@/lib/network-intel-server";
import {
  discoverConnectablePeople,
  enrichPastedLinkedInUrls,
} from "@/lib/network-discover.mjs";
import {
  buildChromeSearches,
  chromeSessionAvailable,
  runChromePeopleDiscover,
} from "@/lib/network-discover-chrome.mjs";
import { linkedinProfileKey, connectionNurtureRank } from "@/lib/network-suggest.mjs";
import { linkedinPhotoUrl } from "@/lib/linkedin-connections.mjs";

function connectedSets(intel: Awaited<ReturnType<typeof loadNetworkIntel>>) {
  const connectedLinkedinKeys = (intel.connections?.all || [])
    .map((c: { linkedin?: string }) => linkedinProfileKey(String(c.linkedin || "")))
    .filter(Boolean);
  const connectedKeys = (intel.connections?.all || []).map(
    (c: { name?: string; company?: string }) =>
      `${String(c.name || "").trim()}\0${String(c.company || "").trim()}`,
  );
  return { connectedLinkedinKeys, connectedKeys };
}

function enrichChromePeople(
  people: Array<Record<string, unknown>>,
  connectedLi: Set<string> | string[],
) {
  const exclude = new Set([...connectedLi].map((k) => String(k).toLowerCase()));
  const out: Array<Record<string, unknown>> = [];
  for (const p of people) {
    const linkedin = String(p.linkedin || "");
    const key = linkedinProfileKey(linkedin);
    if (!key || exclude.has(key)) continue;
    const title = String(p.title || "");
    const nurture = connectionNurtureRank(title);
    if (nurture.seniority === "exec") continue;
    out.push({
      ...p,
      name: String(p.name || key),
      company: String(p.company || ""),
      title,
      linkedin,
      photoUrl: String(p.photoUrl || "") || linkedinPhotoUrl(linkedin),
      domain: p.domain || nurture.domain || "other",
      domains: (p.domains as string[]) || nurture.domains || [],
      seniority: nurture.seniority,
      nurture,
      source: "chrome-session",
      provider: "linkedin-chrome",
    });
  }
  return out;
}

/**
 * Live Suggest discovery.
 * 1) Prefer india-scan LinkedIn Chrome profile (same login as job scraping) — free.
 * 2) Fall back to Brave/SerpAPI/DDG public web search if Chrome session unavailable.
 */
export async function discoverNetworkPeople(opts: {
  domain?: string | null;
} = {}) {
  const intel = await loadNetworkIntel();
  if (!intel || intel.ok === false) {
    return {
      ok: false as const,
      error: "Failed to load network intel",
      people: [] as const,
    };
  }

  const { connectedLinkedinKeys, connectedKeys } = connectedSets(intel);
  const root = careerOpsRoot();

  const companies = (intel.suggestions?.items || []).map(
    (s: {
      company: string;
      primaryDomain?: string;
      domains?: string[];
      role?: string;
    }) => ({
      company: s.company,
      primaryDomain: s.primaryDomain,
      domains: s.domains,
      role: s.role,
    }),
  );

  const chromeOk = chromeSessionAvailable(root);
  if (chromeOk) {
    const searches = buildChromeSearches({
      companies,
      domain: opts.domain || null,
      maxCompanies: 4,
    });
    const chrome = await runChromePeopleDiscover(root, {
      searches,
      excludeSlugs: connectedLinkedinKeys,
      maxPeople: 18,
      headless: true,
    });

    if (chrome.ok !== false && Array.isArray(chrome.people) && chrome.people.length > 0) {
      const people = enrichChromePeople(chrome.people, connectedLinkedinKeys);
      return {
        ok: true,
        source: "chrome-session",
        provider: "linkedin-chrome",
        fetchedAt: chrome.fetchedAt || new Date().toISOString(),
        needsApiKey: false,
        needsLogin: false,
        chromeSession: true,
        note:
          chrome.note ||
          "Live from your india-scan LinkedIn Chrome login (same profile as job scraping). Free — no Brave key. Never sends invites.",
        queries: chrome.queries || searches,
        errors: chrome.errors || [],
        people,
        rules: intel.suggestions?.rules || [],
        companies,
      };
    }

    // Session present but empty / needs re-login — surface that before paid APIs.
    if (chrome.needsLogin || chrome.ok === false) {
      return {
        ok: true,
        source: "chrome-session",
        provider: "linkedin-chrome",
        fetchedAt: new Date().toISOString(),
        needsApiKey: false,
        needsLogin: true,
        chromeSession: true,
        note:
          chrome.error ||
          "LinkedIn Chrome session needs login. Run: node local/india-scan/run.mjs --login linkedin",
        queries: searches,
        errors: chrome.errors || [{ error: chrome.error || "login required" }],
        people: [],
        rules: intel.suggestions?.rules || [],
        companies,
      };
    }
  }

  const live = await discoverConnectablePeople({
    companies,
    domain: opts.domain || null,
    connectedLinkedinKeys,
    connectedKeys,
    maxPeople: 18,
    maxCompanies: 4,
    queriesPerCompany: 1,
  });

  return {
    ...live,
    chromeSession: chromeOk,
    needsLogin: !chromeOk,
    note: chromeOk
      ? live.note
      : `${live.note || ""} Prefer free Chrome login: node local/india-scan/run.mjs --login linkedin (same profile as job scraping).`.trim(),
    rules: intel.suggestions?.rules || [],
    companies,
  };
}

/** Live-enrich pasted LinkedIn profile URLs (photos via unavatar); excludes Connections. */
export async function enrichNetworkPastes(opts: {
  text?: string;
  domain?: string | null;
  companyHint?: string;
} = {}) {
  const intel = await loadNetworkIntel();
  if (!intel || intel.ok === false) {
    return { ok: false as const, error: "Failed to load network intel", people: [] as const };
  }
  const { connectedLinkedinKeys } = connectedSets(intel);
  return enrichPastedLinkedInUrls(opts.text || "", {
    connectedLinkedinKeys,
    domain: opts.domain || "sap",
    companyHint: opts.companyHint || "",
  });
}
