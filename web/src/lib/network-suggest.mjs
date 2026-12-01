/**
 * Network suggestion rules — who is worth visiting on LinkedIn for a long-term
 * relationship that can later support a referral.
 *
 * IMPORTANT: this module never fetches LinkedIn. It only builds people-search
 * URLs the user opens themselves, and ranks companies from the local tracker.
 */

/** Rules shown in the UI — keep in sync with scoreSuggestion() / buildPeopleSuggestions(). */
export const SUGGESTION_RULES = [
  {
    id: "chrome-session-first",
    title: "Prefer your LinkedIn Chrome login (free)",
    detail: "Same india-scan browser profile as job scraping (local/india-scan/.browser-data). Live 2nd-degree people search while logged in — no Brave/SerpAPI fee. We never click Connect or send invites.",
  },
  {
    id: "live-websearch",
    title: "Optional paid web search fallback",
    detail: "If the Chrome session is missing, Suggest can use BRAVE_API_KEY / SERPAPI_KEY for public /in/ URLs. Paste profile URLs anytime for live photo enrich.",
  },
  {
    id: "not-already-connected",
    title: "Only people you can still connect with",
    detail: "Anyone already in your Connections export is excluded. Those stay under My connections.",
  },
  {
    id: "sap-primary",
    title: "SAP first, then adjacent craft lanes",
    detail: "Default lane is SAP. Also surface Full-Stack, AI, DevOps, and Cybersecurity peers — titles vary by JD; we match the domain theme.",
  },
  {
    id: "peer-titles",
    title: "Junior → Senior peers who actually connect",
    detail: "Target Junior / Mid / Senior / Lead engineer-consultant level. Exec hits are dropped.",
  },
  {
    id: "company-in-funnel",
    title: "Only at funnel companies",
    detail: "Live finds run only for employers you’ve Evaluated (fit ≥ 3.5) or Applied+.",
  },
  {
    id: "save-optional",
    title: "Save only if you want",
    detail: "Live results stay in the session until you click Save prospect (writes data/network.md) or Track a sent request.",
  },
  {
    id: "no-blacklist",
    title: "Respect your blacklist",
    detail: "Never suggest connecting at a company you’ve already ruled out.",
  },
  {
    id: "cap-volume",
    title: "Quality over volume",
    detail: "Cap live finds so you visit a few profiles deeply, not dozens of invites.",
  },
];

/** LinkedIn /in/ slug for dedupe — empty if not a profile URL. */
export function linkedinProfileKey(url) {
  const m = String(url || "").match(/linkedin\.com\/in\/([^/?#]+)/i);
  if (!m) return "";
  try {
    return decodeURIComponent(m[1]).replace(/\/$/, "").toLowerCase();
  } catch {
    return m[1].replace(/\/$/, "").toLowerCase();
  }
}

/** Search phrases per domain — thematic, not one rigid JD title. */
export const PEER_TITLE_QUERIES = {
  sap: ["SAP BTP", "SAP CPI", "SAP Integration", "BTP Developer", "S/4HANA Consultant"],
  fullstack: ["Full Stack Engineer", "Software Engineer", "Backend Engineer", "React Developer"],
  devops: ["DevOps Engineer", "SRE", "Platform Engineer", "Cloud Engineer"],
  security: ["Cybersecurity", "Application Security", "Security Engineer", "InfoSec"],
  ai: ["AI Engineer", "ML Engineer", "Generative AI", "LLM Engineer"],
};

/**
 * Domain lanes for grouping connections + suggestions.
 * Order matters: first match wins as primaryDomain (SAP before AI so "SAP Joule" stays SAP).
 */
export const DOMAIN_LANES = [
  {
    id: "sap",
    label: "SAP",
    primary: true,
    // Titles vary wildly (Consultant, Developer, BTP, CPI, Basis, Fiori…) — match theme.
    pattern:
      /\b(sap|btp|cpi|integration suite|integration consultant|integration developer|integration engineer|s\/?4\s*hana|s4hana|fiori|abap|basis|joule|successfactors|concur|hana|ecc|pi\/?po|figaf|is-?u|cloud integration)\b/i,
  },
  {
    id: "ai",
    label: "AI",
    pattern:
      /\b(ai|a\.i\.|ml|machine learning|deep learning|llm|genai|generative|nlp|computer vision|data scientist|agentic|langgraph|langchain|crewai|mcp|fastmcp|rag)\b/i,
  },
  {
    id: "fullstack",
    label: "Full-Stack",
    pattern:
      /\b(full.?stack|fullstack|front.?end|back.?end|software engineer|software developer|web developer|react|next\.?js|node\.?js|fastapi|mern|mean|typescript|javascript)\b/i,
  },
  {
    id: "devops",
    label: "DevOps",
    pattern:
      /\b(devops|sre|site reliability|platform engineer|cloud engineer|kubernetes|k8s|docker|terraform|ci\/?cd|infrastructure|aws|azure devops|gcp)\b/i,
  },
  {
    id: "security",
    label: "Cybersecurity",
    pattern:
      /\b(cyber|security|infosec|appsec|devsecops|soc analyst|penetration|pentest|vulnerability|threat|blue team|red team)\b/i,
  },
];

export const DOMAIN_LABELS = Object.fromEntries([
  ...DOMAIN_LANES.map((d) => [d.id, d.label]),
  ["other", "Other"],
]);

/** Detect all matching domains from a free-text title (JD wording varies). */
export function detectDomains(title) {
  const t = String(title || "");
  const hits = [];
  for (const lane of DOMAIN_LANES) {
    if (lane.pattern.test(t)) hits.push(lane.id);
  }
  return hits;
}

/**
 * Seniority band from title — Junior/Senior peers refer; Directors/VPs rarely do.
 * @returns {'intern'|'junior'|'mid'|'senior'|'lead'|'exec'|'unknown'}
 */
export function detectSeniority(title) {
  const t = String(title || "").toLowerCase();
  if (!t) return "unknown";
  if (/\b(intern|student|campus|trainee|apprentice)\b/.test(t)) return "intern";
  if (/\b(ceo|cto|cfo|coo|chief|president|vp\b|vice president|svp|evp|director|head of|founder|co-founder)\b/.test(t)) {
    return "exec";
  }
  if (/\b(principal|staff|lead|architect)\b/.test(t)) return "lead";
  if (/\b(senior|sr\.?|sde[- ]?3|l[45]\b)\b/.test(t)) return "senior";
  if (/\b(junior|jr\.?|associate|graduate|entry.?level|sde[- ]?1|l[12]\b)\b/.test(t)) return "junior";
  // Bare "Engineer" / "Consultant" / "Developer" → treat as mid-level peer.
  if (/\b(engineer|developer|consultant|specialist|analyst)\b/.test(t)) return "mid";
  return "unknown";
}

/** Junior → Senior (incl. lead/staff) who can realistically accept + refer later. */
export function isReferralPeerSeniority(seniority) {
  return seniority === "junior" || seniority === "mid" || seniority === "senior" || seniority === "lead";
}

const SKIP_STATUS = new Set(["SKIP", "Discarded", "Rejected"]);

/**
 * @param {string} company
 * @param {string} titleQuery
 * @param {{ secondDegree?: boolean }} [opts]
 */
export function peopleSearchUrl(company, titleQuery, opts = {}) {
  const keywords = [titleQuery, company].filter(Boolean).join(" ").trim();
  const params = new URLSearchParams();
  params.set("keywords", keywords);
  params.set("origin", "SWITCH_SEARCH_VERTICAL");
  if (opts.secondDegree !== false) {
    // LinkedIn expects a JSON array string for network filter: ["S"] = 2nd degree.
    params.set("network", '["S"]');
  }
  return `https://www.linkedin.com/search/results/people/?${params.toString()}`;
}

function scoreNum(score) {
  const m = String(score || "").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

function normalizeCompany(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * @param {object} app tracker application row { company, role, score, status, n }
 * @param {{ blacklisted?: Set<string>, warmCompanies?: Set<string>, archetypes?: string[] }} ctx
 */
export function scoreCompanyForSuggest(app, ctx = {}) {
  const company = String(app.company || "").trim();
  if (!company || company === "?") {
    return { ok: false, reason: "undisclosed employer", score: 0, rules: [] };
  }
  const key = normalizeCompany(company);
  if (ctx.blacklisted?.has(key)) {
    return { ok: false, reason: "blacklisted", score: 0, rules: ["no-blacklist"] };
  }

  const status = String(app.status || "");
  if (SKIP_STATUS.has(status)) {
    return { ok: false, reason: `status ${status}`, score: 0, rules: [] };
  }

  const fit = scoreNum(app.score);
  const rules = ["company-in-funnel"];
  let score = 0;

  if (status === "Interview" || status === "Offer" || status === "Hired") {
    score += 40;
    rules.push("fit-floor");
  } else if (status === "Applied" || status === "Responded" || status === "Assessment") {
    score += 30;
    rules.push("fit-floor");
  } else if (fit != null && fit >= 4.0) {
    score += 28;
    rules.push("fit-floor");
  } else if (fit != null && fit >= 3.5) {
    score += 18;
    rules.push("fit-floor");
  } else if (fit != null && fit < 3.5) {
    return { ok: false, reason: `fit ${fit} < 3.5`, score: 0, rules: ["fit-floor"] };
  } else {
    // Evaluated without a usable score — keep only Applied+ path already handled.
    if (status === "Evaluated") {
      return { ok: false, reason: "evaluated without fit ≥ 3.5", score: 0, rules: ["fit-floor"] };
    }
  }

  const roleBlob = `${app.role || ""} ${company}`;
  const domains = detectDomains(roleBlob);
  if (domains.length) {
    score += 10;
    rules.push("peer-titles", "domain-lanes");
  }

  const warm = ctx.warmCompanies?.has(key);
  if (warm) {
    score += 8;
    rules.push("warm-first");
  }

  rules.push("second-degree", "skip-exec-cold", "cap-volume");
  return {
    ok: score > 0,
    reason: warm ? "warm company — nurture first" : "ok",
    score,
    rules,
    warm: !!warm,
    domains: domains.length ? domains : ["fullstack", "sap"],
  };
}

/**
 * Build suggestion cards from tracker applications.
 *
 * @param {Array<{company:string, role:string, score:string, status:string, n?:string|number}>} apps
 * @param {{ blacklisted?: string[], warmCompanies?: string[], max?: number }} [opts]
 */
export function buildSuggestions(apps, opts = {}) {
  const max = Number.isFinite(opts.max) ? opts.max : 18;
  const blacklisted = new Set((opts.blacklisted || []).map(normalizeCompany));
  const warmCompanies = new Set((opts.warmCompanies || []).map(normalizeCompany));

  const byCompany = new Map();
  for (const app of apps || []) {
    const verdict = scoreCompanyForSuggest(app, { blacklisted, warmCompanies });
    if (!verdict.ok) continue;
    const key = normalizeCompany(app.company);
    const prev = byCompany.get(key);
    if (prev && prev.priority >= verdict.score) continue;

    // Prefer SAP search packs first when the role touches SAP; otherwise domain order.
    const domainOrder = ["sap", "ai", "fullstack", "devops", "security"];
    const orderedDomains = [
      ...domainOrder.filter((d) => verdict.domains.includes(d)),
      ...verdict.domains.filter((d) => !domainOrder.includes(d)),
    ];
    const packs = [];
    for (const d of orderedDomains) {
      const qs = PEER_TITLE_QUERIES[d] || [];
      packs.push(...qs.slice(0, d === "sap" ? 2 : 1));
    }
    if (!packs.length) {
      packs.push(...PEER_TITLE_QUERIES.sap.slice(0, 2), ...PEER_TITLE_QUERIES.fullstack.slice(0, 1));
    }

    const titleQueries = [...new Set(packs)].slice(0, 4);
    const primaryDomain = orderedDomains[0] || "sap";
    byCompany.set(key, {
      company: app.company,
      role: app.role,
      status: app.status,
      fit: app.score,
      trackerNum: app.n ?? app.num ?? null,
      priority: verdict.score + (primaryDomain === "sap" ? 5 : 0),
      warm: verdict.warm,
      domains: orderedDomains,
      primaryDomain,
      rules: verdict.rules,
      why: verdict.warm
        ? `You already have connections at ${app.company} (see My connections). Suggest only new 2nd-degree peers below — don’t re-request people you’re already linked with.`
        : `Funnel fit (${app.status || "Evaluated"}${app.score ? `, ${app.score}` : ""}). Open a 2nd-degree search and connect with Junior–Senior peers in ${orderedDomains.map((d) => DOMAIN_LABELS[d] || d).join(" / ")}.`,
      searches: titleQueries.map((q) => ({
        label: q,
        url: peopleSearchUrl(app.company, q, { secondDegree: true }),
      })),
    });
  }

  return [...byCompany.values()]
    .sort((a, b) => b.priority - a.priority || String(a.company).localeCompare(String(b.company)))
    .slice(0, max);
}

/**
 * Named people for the Suggest tab — only people you can still connect with.
 *
 * Source is the relationship board (prospects), never Connections.csv.
 * Anyone whose LinkedIn slug (or name+company) already appears in Connections
 * is excluded — those belong under My connections.
 *
 * @param {Array<Record<string, unknown>>} networkPeople rows from data/network.md
 * @param {{
 *   connectedKeys?: Set<string>|string[],
 *   connectedLinkedinKeys?: Set<string>|string[],
 *   photoUrlFor?: (linkedin: string) => string,
 *   domain?: string|null,
 *   max?: number,
 * }} [opts]
 */
export function buildPeopleSuggestions(networkPeople, opts = {}) {
  const max = Number.isFinite(opts.max) ? opts.max : 24;
  const domain = opts.domain && opts.domain !== "all" ? opts.domain : null;
  const connectedKeys = new Set(
    [...(opts.connectedKeys || [])].map((k) => String(k).toLowerCase()),
  );
  const connectedLi = new Set(
    [...(opts.connectedLinkedinKeys || [])].map((k) => String(k).toLowerCase()).filter(Boolean),
  );
  const photoUrlFor =
    typeof opts.photoUrlFor === "function" ? opts.photoUrlFor : () => "";

  /** Stages that still need a connection accept — not already connected. */
  const OPEN_STAGES = new Set(["prospect"]);

  const rows = [];
  for (const p of networkPeople || []) {
    const stage = String(p.stage || "prospect").toLowerCase();
    if (!OPEN_STAGES.has(stage)) continue;

    const name = String(p.name || "").trim();
    const company = String(p.company || "").trim();
    if (!name) continue;

    const linkedin = String(p.linkedin || "").trim();
    const liKey = linkedinProfileKey(linkedin);
    if (liKey && connectedLi.has(liKey)) continue;

    const nameKey = `${name}\0${company}`.toLowerCase();
    if (connectedKeys.has(nameKey)) continue;

    const titleHint = String(p.why || p.notes || p.type || "");
    const nurture = connectionNurtureRank(titleHint);
    if (domain) {
      const domains = Array.isArray(nurture.domains) ? nurture.domains : [];
      if (nurture.domain !== domain && !domains.includes(domain) && domain !== "other") {
        // Prospects often lack a job title — keep them when domain filter is set
        // only if why/notes mention the lane; otherwise show under "all".
        continue;
      }
    }

    const primaryDomain = nurture.domain || "other";
    const sapBoost = primaryDomain === "sap" ? 20 : 5;
    rows.push({
      name,
      company,
      title: titleHint || "Open to connect",
      linkedin,
      photoUrl: linkedin ? photoUrlFor(linkedin) : "",
      stage,
      tracked: true,
      nurture,
      domain: primaryDomain,
      domains: nurture.domains || [],
      seniority: nurture.seniority || "unknown",
      score: 80 + sapBoost,
      why: "Prospect — not connected yet. Open their profile and send a request yourself.",
    });
  }

  return rows
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)))
    .slice(0, max);
}

/**
 * Classify a connection title for nurture + domain grouping.
 * Titles/JDs vary — we match thematic domains, not one exact job name.
 *
 * @param {string} title
 */
export function connectionNurtureRank(title) {
  const raw = String(title || "");
  const t = raw.toLowerCase();
  const domains = detectDomains(raw);
  const primaryDomain = domains[0] || "other";
  const seniority = detectSeniority(raw);
  const referralPeer = domains.length > 0 && isReferralPeerSeniority(seniority);

  if (!t) {
    return {
      rank: 40,
      band: "unknown",
      domain: "other",
      domains: [],
      seniority: "unknown",
      referralPeer: false,
      tip: "No title in export — open the profile and judge domain + level.",
    };
  }
  if (seniority === "intern") {
    return {
      rank: 10,
      band: "low",
      domain: primaryDomain,
      domains,
      seniority,
      referralPeer: false,
      tip: "Intern/student — fine socially, weak referral leverage soon.",
    };
  }
  if (seniority === "exec") {
    return {
      rank: 25,
      band: "exec",
      domain: primaryDomain,
      domains,
      seniority,
      referralPeer: false,
      tip: "Director/VP/exec — don’t cold-ask; only nurture if you already have rapport.",
    };
  }
  if (/\b(recruiter|talent acquisition|talent partner|sourcer|people partner)\b/.test(t)) {
    return {
      rank: 45,
      band: "recruiter",
      domain: "other",
      domains: [],
      seniority,
      referralPeer: false,
      tip: "Recruiter — useful for process, weaker for a long-term craft peer relationship.",
    };
  }

  if (referralPeer) {
    // SAP primary gets the highest rank; other craft peers still strong.
    const domainBoost = primaryDomain === "sap" ? 20 : primaryDomain === "ai" ? 12 : 8;
    const levelBoost = seniority === "senior" || seniority === "mid" ? 6 : seniority === "junior" ? 4 : 2;
    return {
      rank: 70 + domainBoost + levelBoost,
      band: "peer",
      domain: primaryDomain,
      domains,
      seniority,
      referralPeer: true,
      tip: `${DOMAIN_LABELS[primaryDomain] || primaryDomain} ${seniority} peer — best lane to engage and earn a referral later. Job titles vary; the domain is what matters.`,
    };
  }

  if (domains.length) {
    return {
      rank: 58,
      band: "adjacent",
      domain: primaryDomain,
      domains,
      seniority,
      referralPeer: false,
      tip: `${DOMAIN_LABELS[primaryDomain] || primaryDomain} but seniority unclear — open the profile before investing.`,
    };
  }

  return {
    rank: 50,
    band: "other",
    domain: "other",
    domains: [],
    seniority,
    referralPeer: false,
    tip: "Outside your craft lanes — connect only if the company/person is strategically worth it.",
  };
}
