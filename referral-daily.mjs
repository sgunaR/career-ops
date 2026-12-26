#!/usr/bin/env node
/**
 * referral-daily.mjs — Daily Referral Connects runner
 *
 * Rotates through apply-funnel companies (Evaluated ≥ 4.0), discovers fresh
 * 2nd-degree peers via india-scan LinkedIn Chrome (when available), and appends
 * to data/referral-connects.md. Distinct from data/network.md and Connections.csv.
 *
 *   node referral-daily.mjs plan [--json]
 *   node referral-daily.mjs run [--json] [--top-up] [--refresh]
 *   node referral-daily.mjs fill [--json] [--batch N]   # ≥3 mid-level peers per funnel company
 *   node referral-daily.mjs mark --linkedin <url> --status invited|connected|skip|pending [--note text]
 *   node referral-daily.mjs status [--json]
 *   node referral-daily.mjs people --n <tracker#> [--find] [--json]   # who to ask for one job; --find runs a LinkedIn search
 */

import { readFileSync } from "node:fs";
import { writeFileAtomic } from "./tracker-utils.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCareerOpsRoot } from "./path-resolver.mjs";
import { parseApplications } from "./web/src/lib/tracker-table.mjs";
import { resolveTrackerPath } from "./web/src/lib/core/tracker-files.mjs";
import {
  chromeSessionAvailable,
  chromeDiscoverTimeoutMs,
  runChromePeopleDiscover,
} from "./web/src/lib/network-discover-chrome.mjs";
import { linkedinProfileKey } from "./web/src/lib/network-suggest.mjs";
import { parseConnections } from "./web/src/lib/linkedin-connections.mjs";
import {
  REFERRAL_PEERS_PER_COMPANY,
  REFERRAL_COMPANIES_PER_DAY,
  companiesNeedingPeers,
  countGoodPeersForCompany,
  isGoodReferralPeer,
  cleanPeerName,
  cleanPeerTitle,
  titleIndicatesOtherEmployer,
} from "./web/src/lib/referral-peer.mjs";
import {
  buildReferralDiscoverPayload,
  buildReferralFunnel,
  compactReferralConnectsFile,
  focusCompaniesForSection,
  formatDailySection,
  loadReferralState,
  markReferralRow,
  manualSearchLinks,
  pickDailyCompanies,
  readReferralConnects,
  rebuildDailySection,
  registerSeenSlugs,
  saveReferralState,
  sectionForDate,
  slugsFromConnects,
  todayISO,
  writeDailySection,
} from "./web/src/lib/referral-daily.mjs";
import { findReferralPeople, loadReferralPeople } from "./web/src/lib/referral-people.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const codeRoot = __dirname;

function flag(argv, name) {
  return argv.includes(name);
}

function flagValue(argv, name) {
  const i = argv.indexOf(name);
  if (i === -1 || i === argv.length - 1) return null;
  return argv[i + 1];
}

function readApps(dataRoot) {
  const tracker = resolveTrackerPath(dataRoot, process.env);
  const text = readFileSync(tracker, "utf8");
  return parseApplications(text, dataRoot, codeRoot);
}

function readBlacklist(dataRoot) {
  try {
    const raw = readFileSync(path.join(dataRoot, "data", "blacklist.md"), "utf8");
    const out = [];
    for (const line of raw.split("\n")) {
      if (!line.startsWith("|")) continue;
      const cells = line.split("|").map((c) => c.trim());
      if (cells.length < 3) continue;
      const company = cells[1];
      if (!company || /^(company|#|-+)/i.test(company)) continue;
      out.push(company);
    }
    return out;
  } catch {
    return [];
  }
}

function connectedSlugs(dataRoot) {
  try {
    const raw = readFileSync(path.join(dataRoot, "data", "Connections.csv"), "utf8");
    const { connections } = parseConnections(raw);
    return (connections || [])
      .map((c) => linkedinProfileKey(String(c.linkedin || "")))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function enrichPeople(people, exclude) {
  const out = [];
  for (const p of people || []) {
    const linkedin = String(p.linkedin || "");
    const key = linkedinProfileKey(linkedin);
    if (!key || exclude.has(key)) continue;
    const name = cleanPeerName(String(p.name || key));
    const title = cleanPeerTitle(String(p.title || ""), name);
    const company = String(p.company || "");
    if (titleIndicatesOtherEmployer(title, company)) continue;
    if (!isGoodReferralPeer(name, title)) continue;
    out.push({
      name,
      company: String(p.company || ""),
      title,
      linkedin,
      notes: String(p.notes || ""),
    });
  }
  return out;
}

async function discoverCompanies(dataRoot, companies, exclude) {
  if (!chromeSessionAvailable(codeRoot)) {
    return { people: [], source: "none", note: "Chrome session missing — node local/india-scan/run.mjs --login linkedin" };
  }
  const payload = buildReferralDiscoverPayload(companies, { minPerCompany: REFERRAL_PEERS_PER_COMPANY });
  const chrome = await runChromePeopleDiscover(
    codeRoot,
    {
      ...payload,
      excludeSlugs: [...exclude],
      headless: false,
    },
    { timeoutMs: chromeDiscoverTimeoutMs(companies.length) },
  );
  let people = [];
  let note = "";
  if (chrome.ok !== false && Array.isArray(chrome.people) && chrome.people.length) {
    people = enrichPeople(chrome.people, exclude);
    note = String(chrome.note || "");
    return { people, source: "chrome-session", note };
  }
  const err0 = chrome.errors?.[0]?.error;
  note = String(chrome.error || err0 || chrome.note || "discover failed");
  return { people, source: "none", note };
}

function mergeIntoToday(dataRoot, funnel, companies, people, existing, date) {
  const focus = focusCompaniesForSection(funnel, [
    ...(existing?.rows || []),
    ...people.map((p) => ({ company: p.company })),
  ]);
  if (existing) {
    writeDailySection(dataRoot, date, rebuildDailySection(date, focus, existing.rows, people));
  } else {
    const { body } = formatDailySection(date, focus, people);
    writeDailySection(dataRoot, date, body);
  }
}

async function cmdPlan(dataRoot, asJson) {
  const apps = readApps(dataRoot);
  const funnel = buildReferralFunnel(apps, { blacklisted: readBlacklist(dataRoot), minScore: 4.0 });
  const state = loadReferralState(dataRoot);
  const pick = pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY });
  const payload = {
    date: todayISO(),
    funnelCount: funnel.length,
    companies: pick.companies,
    nextCursor: pick.nextCursor,
    manualLinks: manualSearchLinks(pick.companies),
    chromeSession: chromeSessionAvailable(codeRoot),
  };
  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  console.log(`Referral daily plan — ${payload.date}`);
  console.log(`Funnel: ${payload.funnelCount} companies (≥ 4.0)`);
  console.log(`Today's focus (${pick.companies.length}):`);
  for (const c of pick.companies) {
    console.log(`  • ${c.company} — ${c.role || ""} (${c.status || ""} ${c.fit || ""})`);
  }
  if (!payload.chromeSession) {
    console.log("\nChrome: not ready — node local/india-scan/run.mjs --login linkedin");
  }
}

async function cmdRun(dataRoot, asJson, opts = {}) {
  const refresh = Boolean(opts.refresh);
  const topUp = opts.topUp !== false;
  compactReferralConnectsFile(dataRoot);
  const date = todayISO();
  const content = readReferralConnects(dataRoot);
  const existing = sectionForDate(content, date);
  const apps = readApps(dataRoot);
  const funnel = buildReferralFunnel(apps, { blacklisted: readBlacklist(dataRoot), minScore: 4.0 });
  let state = loadReferralState(dataRoot);
  const pick = pickDailyCompanies(funnel, state, { perDay: REFERRAL_COMPANIES_PER_DAY });
  let companies = pick.companies;

  if (existing?.rows?.length && !refresh && !topUp) {
    const need = companiesNeedingPeers(companies, existing.rows);
    if (!need.length) {
      const msg = {
        ok: true,
        idempotent: true,
        date,
        peersPerCompany: REFERRAL_PEERS_PER_COMPANY,
        note: `Daily companies have ≥${REFERRAL_PEERS_PER_COMPANY} mid-level peers. Run: node referral-daily.mjs fill`,
      };
      if (asJson) console.log(JSON.stringify(msg, null, 2));
      else console.log(msg.note);
      return;
    }
    companies = need;
  } else if (topUp && existing) {
    companies = companiesNeedingPeers(pick.companies, existing.rows);
    if (!companies.length) companies = pick.companies;
  }

  if (!companies.length) {
    const err = { ok: false, error: "No funnel companies at Evaluated ≥ 4.0" };
    if (asJson) console.log(JSON.stringify(err));
    else console.error(err.error);
    process.exitCode = 1;
    return;
  }

  const exclude = new Set([
    ...state.seenSlugs,
    ...connectedSlugs(dataRoot),
    ...slugsFromConnects(content),
  ]);

  const { people, source, note } = await discoverCompanies(dataRoot, companies, exclude);
  mergeIntoToday(dataRoot, funnel, companies, people, existing, date);

  state = {
    ...state,
    companyCursor: pick.nextCursor,
    lastRunDate: date,
    seenSlugs: registerSeenSlugs(state.seenSlugs, people),
  };
  saveReferralState(dataRoot, state);

  const section = sectionForDate(readReferralConnects(dataRoot), date);
  const quota = companies.map((c) => ({
    company: c.company,
    goodPeers: countGoodPeersForCompany(section?.rows || [], c.company),
    target: REFERRAL_PEERS_PER_COMPANY,
  }));
  const payload = {
    ok: true,
    date,
    source,
    peersPerCompany: REFERRAL_PEERS_PER_COMPANY,
    companies: companies.map((c) => c.company),
    people: section?.rows?.length ?? 0,
    quota,
    note,
    manualLinks: manualSearchLinks(companies),
  };
  if (asJson) console.log(JSON.stringify(payload, null, 2));
  else {
    console.log(`Queue: ${payload.people} rows (${source})`);
    for (const q of quota) console.log(`  ${q.company}: ${q.goodPeers}/${q.target} peers`);
    if (note) console.log(note);
  }
}

async function cmdFill(dataRoot, asJson, argv) {
  const batch = Math.max(1, Number(flagValue(argv, "--batch")) || 4);
  compactReferralConnectsFile(dataRoot);
  const apps = readApps(dataRoot);
  const funnel = buildReferralFunnel(apps, { blacklisted: readBlacklist(dataRoot), minScore: 4.0 });
  const date = todayISO();
  let state = loadReferralState(dataRoot);
  let existing = sectionForDate(readReferralConnects(dataRoot), date);

  for (let i = 0; i < funnel.length; i += batch) {
    const slice = funnel.slice(i, i + batch);
    const sliceNeed = companiesNeedingPeers(slice, existing?.rows || []);
    if (!sliceNeed.length) continue;
    const exclude = new Set([
      ...state.seenSlugs,
      ...connectedSlugs(dataRoot),
      ...slugsFromConnects(readReferralConnects(dataRoot)),
    ]);
    const { people, source, note } = await discoverCompanies(dataRoot, sliceNeed, exclude);
    existing = sectionForDate(readReferralConnects(dataRoot), date);
    mergeIntoToday(dataRoot, funnel, sliceNeed, people, existing, date);
    state = {
      ...state,
      lastRunDate: date,
      seenSlugs: registerSeenSlugs(state.seenSlugs, people),
    };
    saveReferralState(dataRoot, state);
    existing = sectionForDate(readReferralConnects(dataRoot), date);
    if (!asJson) console.log(`Batch ${Math.floor(i / batch) + 1}: +${people.length} (${source}) ${note || ""}`);
  }

  const section = sectionForDate(readReferralConnects(dataRoot), date);
  const quota = funnel.map((c) => ({
    company: c.company,
    goodPeers: countGoodPeersForCompany(section?.rows || [], c.company),
    target: REFERRAL_PEERS_PER_COMPANY,
  }));
  if (asJson) console.log(JSON.stringify({ ok: true, date, quota, people: section?.rows?.length ?? 0 }));
  else {
    console.log(`Fill complete — ${section?.rows?.length ?? 0} rows`);
    for (const q of quota) console.log(`  ${q.company}: ${q.goodPeers}/${q.target}`);
  }
}

function cmdMark(dataRoot, argv) {
  const linkedin = flagValue(argv, "--linkedin");
  const status = flagValue(argv, "--status");
  const note = flagValue(argv, "--note");
  if (!linkedin || !status) {
    console.error("Usage: node referral-daily.mjs mark --linkedin <url> --status invited|connected|skip|pending");
    process.exitCode = 1;
    return;
  }
  markReferralRow(dataRoot, linkedin, status, note);
  console.log(JSON.stringify({ ok: true, status }));
}

function cmdStatus(dataRoot, asJson) {
  const state = loadReferralState(dataRoot);
  const content = readReferralConnects(dataRoot);
  const today = sectionForDate(content, todayISO());
  const payload = {
    date: todayISO(),
    lastRunDate: state.lastRunDate,
    companyCursor: state.companyCursor,
    seenSlugs: state.seenSlugs.length,
    todayPending: (today?.rows || []).filter((r) => r.status === "pending").length,
    todayTotal: today?.rows?.length ?? 0,
  };
  if (asJson) console.log(JSON.stringify(payload, null, 2));
  else {
    console.log(`Today: ${payload.todayTotal} rows (${payload.todayPending} pending)`);
    console.log(`Rotation cursor: ${payload.companyCursor} · seen slugs: ${payload.seenSlugs}`);
  }
}

async function cmdPeople(dataRoot, asJson, argv) {
  const n = flagValue(argv, "--n");
  const app = readApps(dataRoot).find((a) => String(a.n) === n);
  if (!app) {
    console.error(n ? `No tracker row ${n}` : "Usage: node referral-daily.mjs people --n <tracker#> [--find] [--json]");
    process.exitCode = 1;
    return;
  }
  const file = /\((?:\.\.\/)?(reports\/[^)]+\.md)\)/.exec(app.report)?.[1];
  const report = file ? readFileSync(path.join(dataRoot, file), "utf8") : "";
  const result = flag(argv, "--find")
    ? await findReferralPeople({ dataRoot, codeRoot, app, report, day: todayISO(), writeFile: writeFileAtomic })
    : loadReferralPeople(dataRoot, app, report);
  if (asJson) return console.log(JSON.stringify(result, null, 2));
  if (result.error) console.error(result.error);
  console.log(`#${app.n} ${app.company} — ${app.role}: ${result.people.length} people${result.foundAt ? ` (searched ${result.foundAt})` : ""}`);
  for (const p of result.people) console.log(`  • ${p.name} — ${p.headline}\n    ${p.why.join(" · ")}\n    ${p.linkedin}`);
  if (!result.people.length) for (const s of result.searches) console.log(`  ${s.label.replace("{title}", s.title)}: ${s.query}\n    ${s.url}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const asJson = flag(argv, "--json");
  const refresh = flag(argv, "--refresh");
  const topUp = flag(argv, "--top-up") || (!refresh && !flag(argv, "--no-top-up"));
  const cmd = argv.find((a) => !a.startsWith("-")) || "plan";
  const dataRoot = getCareerOpsRoot();

  if (cmd === "plan") await cmdPlan(dataRoot, asJson);
  else if (cmd === "run") await cmdRun(dataRoot, asJson, { refresh, topUp: topUp || refresh });
  else if (cmd === "fill") await cmdFill(dataRoot, asJson, argv);
  else if (cmd === "mark") cmdMark(dataRoot, argv);
  else if (cmd === "status") cmdStatus(dataRoot, asJson);
  else if (cmd === "people") await cmdPeople(dataRoot, asJson, argv);
  else if (cmd === "compact") {
    compactReferralConnectsFile(dataRoot);
    if (asJson) console.log(JSON.stringify({ ok: true, compact: true }));
    else console.log("Compacted data/referral-connects.md");
  } else {
    console.error("Unknown command. Use: plan | run | fill | mark | status | people");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});