import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot, readApplications } from "@/lib/career-ops";
import { atomicWrite } from "@/lib/core/safe-write";
import { resolveCodeRoot } from "@/lib/core/code-root.mjs";
import { linkedinProfileKey } from "@/lib/network-suggest.mjs";
import {
  chromeSessionAvailable,
  chromeDiscoverTimeoutMs,
  runChromePeopleDiscover,
} from "@/lib/network-discover-chrome.mjs";
import { parseConnections, linkedinPhotoUrl } from "@/lib/linkedin-connections.mjs";
import {
  buildReferralDiscoverPayload,
  buildReferralFunnel,
  focusCompaniesForSection,
  loadReferralState,
  markReferralRow,
  manualSearchLinks,
  parseReferralConnects,
  pickDailyCompanies,
  readReferralConnects,
  rebuildDailySection,
  registerSeenSlugs,
  saveReferralState,
  sectionForDate,
  slugsFromConnects,
  todayISO,
  writeDailySection,
  formatDailySection,
  compactReferralConnectsFile,
} from "@/lib/referral-daily.mjs";
import {
  REFERRAL_PEERS_PER_COMPANY,
  REFERRAL_COMPANIES_PER_DAY,
  companiesNeedingPeers,
  countGoodPeersForCompany,
  isGoodReferralPeer,
  cleanPeerName,
  cleanPeerTitle,
  titleIndicatesOtherEmployer,
} from "@/lib/referral-peer.mjs";

function readText(abs: string): string | null {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

function parseBlacklistCompanies(content: string | null): string[] {
  if (!content) return [];
  const out: string[] = [];
  for (const raw of content.split("\n")) {
    if (!raw.startsWith("|")) continue;
    const cells = raw.split("|").map((c) => c.trim());
    if (cells.length < 3) continue;
    const company = cells[1];
    if (!company || /^(company|#|-+)/i.test(company)) continue;
    out.push(company);
  }
  return out;
}

function connectedLinkedinSlugs(dataRoot: string): string[] {
  const csv = path.join(dataRoot, "data", "Connections.csv");
  const text = readText(csv);
  if (!text) return [];
  const parsed = parseConnections(text);
  return (parsed.connections || [])
    .map((c: { linkedin?: string }) => linkedinProfileKey(String(c.linkedin || "")))
    .filter(Boolean);
}

function enrichPeople(
  people: Array<Record<string, unknown>>,
  exclude: Set<string>,
) {
  const out: Array<Record<string, unknown>> = [];
  for (const p of people) {
    const linkedin = String(p.linkedin || "");
    const key = linkedinProfileKey(linkedin);
    if (!key || exclude.has(key)) continue;
    const name = cleanPeerName(String(p.name || ""));
    const title = cleanPeerTitle(String(p.title || ""), name);
    const company = String(p.company || "");
    if (titleIndicatesOtherEmployer(title, company)) continue;
    if (!isGoodReferralPeer(name, title)) continue;
    out.push({
      name,
      company: String(p.company || ""),
      title,
      linkedin,
      photoUrl: String(p.photoUrl || "") || linkedinPhotoUrl(linkedin),
      notes: String(p.notes || ""),
    });
  }
  return out;
}

function loadFunnel(dataRoot: string) {
  const apps = readApplications();
  const blacklisted = parseBlacklistCompanies(
    readText(path.join(dataRoot, "data", "blacklist.md")),
  );
  return buildReferralFunnel(apps, { blacklisted, minScore: 4.0 });
}

export function loadReferralDailyView() {
  const dataRoot = careerOpsRoot();
  const codeRoot = resolveCodeRoot(process.cwd(), process.env);
  const funnel = loadFunnel(dataRoot);
  const state = loadReferralState(dataRoot);
  const date = todayISO();
  const content = readReferralConnects(dataRoot);
  const todaySection = sectionForDate(content, date);
  const pick = pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY });

  return {
    ok: true as const,
    date,
    funnelCount: funnel.length,
    peersPerCompany: REFERRAL_PEERS_PER_COMPANY,
    companies: pick.companies,
    funnel: funnel.slice(0, 12),
    todaySection,
    state: {
      companyCursor: state.companyCursor,
      lastRunDate: state.lastRunDate,
      seenCount: state.seenSlugs.length,
    },
    chromeSession: chromeSessionAvailable(codeRoot),
    manualLinks: manualSearchLinks(pick.companies),
    parsed: parseReferralConnects(content),
  };
}

async function discoverForCompanies(
  dataRoot: string,
  companies: Array<Record<string, unknown>>,
  exclude: Set<string>,
) {
  const codeRoot = resolveCodeRoot(process.cwd(), process.env);
  let people: Array<Record<string, unknown>> = [];
  let source = "none";
  let discoverNote = "";

  if (!chromeSessionAvailable(codeRoot)) {
    return {
      people,
      source,
      discoverNote:
        "LinkedIn Chrome profile missing — run: node local/india-scan/run.mjs --login linkedin",
      needsLogin: true,
    };
  }

  const payload = buildReferralDiscoverPayload(companies as never, {
    minPerCompany: REFERRAL_PEERS_PER_COMPANY,
  });
  const chrome = await runChromePeopleDiscover(
    codeRoot,
    {
      ...payload,
      excludeSlugs: [...exclude],
      headless: false,
    },
    { timeoutMs: chromeDiscoverTimeoutMs(companies.length) },
  );

  if (chrome.ok !== false && Array.isArray(chrome.people) && chrome.people.length) {
    people = enrichPeople(chrome.people, exclude);
    source = "chrome-session";
    discoverNote = String(chrome.note || "");
  } else if (chrome.needsLogin) {
    discoverNote =
      "LinkedIn session expired — run: node local/india-scan/run.mjs --login linkedin";
  } else {
    const err0 = (chrome.errors as Array<{ error?: string }> | undefined)?.[0]?.error;
    discoverNote = String(chrome.error || err0 || chrome.note || "Chrome discover failed");
  }

  const needsLogin = Boolean(chrome.needsLogin) || /login/i.test(discoverNote);

  return {
    people,
    source,
    discoverNote,
    needsLogin,
  };
}

export async function runReferralDailyDiscover(
  opts: { refresh?: boolean; fillFunnel?: boolean; topUp?: boolean } = {},
) {
  const dataRoot = careerOpsRoot();
  compactReferralConnectsFile(dataRoot, (p, d) => atomicWrite(p, d));
  const date = todayISO();
  const content = readReferralConnects(dataRoot);
  const existing = sectionForDate(content, date);
  const funnel = loadFunnel(dataRoot);
  let state = loadReferralState(dataRoot);

  let companies = opts.fillFunnel
    ? funnel
    : pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY }).companies;

  if (existing?.rows?.length && !opts.fillFunnel && !opts.refresh) {
    const need = companiesNeedingPeers(companies, existing.rows);
    if (need.length === 0 && !opts.topUp) {
      return {
        ok: true as const,
        idempotent: true,
        date,
        people: existing.rows,
        peersPerCompany: REFERRAL_PEERS_PER_COMPANY,
        note: `Today's queue has ≥${REFERRAL_PEERS_PER_COMPANY} mid-level peers for the daily companies. Use Fill funnel or top-up to add more employers.`,
      };
    }
    if (need.length) companies = need;
    else if (opts.topUp) {
      const pick = pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY });
      companies = companiesNeedingPeers(pick.companies, existing.rows);
      if (!companies.length) companies = pick.companies;
    }
  }

  if (!companies.length) {
    return {
      ok: false as const,
      error: "No funnel companies at Evaluated ≥ 4.0",
      people: [] as const,
    };
  }

  let people: Array<Record<string, unknown>> = [];
  let source = "none";
  let discoverNote = "";
  let needsLogin = false;

  if (opts.fillFunnel && companies.length > 3) {
    const batch = 3;
    let sectionRows = existing?.rows || [];
    for (let i = 0; i < companies.length; i += batch) {
      const slice = companies.slice(i, i + batch) as never;
      const sliceNeed = companiesNeedingPeers(slice, sectionRows);
      if (!sliceNeed.length) continue;
      const exclude = new Set([
        ...state.seenSlugs,
        ...connectedLinkedinSlugs(dataRoot),
        ...slugsFromConnects(readReferralConnects(dataRoot)),
      ]);
      const batchResult = await discoverForCompanies(dataRoot, sliceNeed as never, exclude);
      if (batchResult.source !== "none") source = batchResult.source;
      if (batchResult.discoverNote) discoverNote = batchResult.discoverNote;
      needsLogin = needsLogin || batchResult.needsLogin;
      const fresh = readReferralConnects(dataRoot);
      const ex = sectionForDate(fresh, date);
      sectionRows = ex?.rows || sectionRows;
      const focus = focusCompaniesForSection(funnel, [
        ...sectionRows,
        ...batchResult.people.map((p) => ({ company: p.company })),
      ]);
      const body = rebuildDailySection(
        date,
        focus,
        sectionRows,
        batchResult.people,
      );
      writeDailySection(dataRoot, date, body, (p, d) => atomicWrite(p, d));
      state = {
        ...state,
        seenSlugs: registerSeenSlugs(state.seenSlugs, batchResult.people),
      };
      saveReferralState(dataRoot, state, (p, d) => atomicWrite(p, d));
      sectionRows = sectionForDate(readReferralConnects(dataRoot), date)?.rows || sectionRows;
      people = [...people, ...batchResult.people];
    }
  } else {
    const exclude = new Set([
      ...state.seenSlugs,
      ...connectedLinkedinSlugs(dataRoot),
      ...slugsFromConnects(content),
    ]);
    const result = await discoverForCompanies(dataRoot, companies as never, exclude);
    people = result.people;
    source = result.source;
    discoverNote = result.discoverNote;
    needsLogin = result.needsLogin;

    const focus = focusCompaniesForSection(funnel, [
      ...(existing?.rows || []),
      ...people.map((p) => ({ company: p.company })),
    ]);

    if (existing) {
      const body = rebuildDailySection(date, focus, existing.rows, people);
      writeDailySection(dataRoot, date, body, (p, d) => atomicWrite(p, d));
    } else {
      const { body } = formatDailySection(date, focus, people);
      writeDailySection(dataRoot, date, body, (p, d) => atomicWrite(p, d));
    }
  }

  if (!opts.fillFunnel) {
    const pick = pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY });
    state = {
      ...state,
      companyCursor: pick.nextCursor,
      lastRunDate: date,
      seenSlugs: registerSeenSlugs(state.seenSlugs, people),
    };
    saveReferralState(dataRoot, state, (p, d) => atomicWrite(p, d));
  } else {
    state = {
      ...state,
      lastRunDate: date,
      seenSlugs: registerSeenSlugs(state.seenSlugs, people),
    };
    saveReferralState(dataRoot, state, (p, d) => atomicWrite(p, d));
  }

  const updated = sectionForDate(readReferralConnects(dataRoot), date);
  const quota = summarizeQuota(funnel, updated?.rows || []);

  return {
    ok: true as const,
    idempotent: false,
    date,
    source,
    needsLogin,
    peersPerCompany: REFERRAL_PEERS_PER_COMPANY,
    companies,
    people: updated?.rows ?? [],
    quota,
    discoverNote,
    manualLinks: manualSearchLinks(companies as never),
  };
}

function summarizeQuota(
  funnel: Array<{ company: string }>,
  rows: Array<{ company?: string; name?: string; title?: string; status?: string }>,
) {
  return funnel.map((c) => ({
    company: c.company,
    goodPeers: countGoodPeersForCompany(rows, c.company),
    target: REFERRAL_PEERS_PER_COMPANY,
  }));
}

export function markReferralPerson(linkedin: string, status: string, note?: string) {
  const dataRoot = careerOpsRoot();
  markReferralRow(dataRoot, linkedin, status, note, (p, d) => atomicWrite(p, d));
  const content = readReferralConnects(dataRoot);
  const todaySection = sectionForDate(content, todayISO());
  return { ok: true as const, status, todaySection };
}