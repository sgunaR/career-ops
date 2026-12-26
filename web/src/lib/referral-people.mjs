/**
 * People to ask for a referral on one tracked job.
 *
 * Existing LinkedIn connections come first. The rest come from a small
 * people search in the scan browser, whose account need not be the
 * candidate's own: how close a result is to that account is ignored.
 * Nothing here sends anything.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as yaml from "js-yaml";
import { parseConnections } from "./linkedin-connections.mjs";
import { detectDomains, detectSeniority, linkedinProfileKey, PEER_TITLE_QUERIES } from "./network-suggest.mjs";
import { backedPoints, pickPoints, referralMessage } from "./referral-message.mjs";

export const MAX_PEOPLE = 6;
const SEARCH_TIMEOUT_MS = 180_000;
const STORE = path.join("data", "referral-people.json");

/** @typedef {{ name: string, headline: string, location: string, current: string, linkedin: string, connected: boolean, why: string[], score: number, message: string, note: string }} ReferralPerson */
/** @typedef {{ name: string, city: string, colleges: string[], employers: string[], note: string, pitch: import("./referral-message.mjs").ReferralPitch }} Candidate */

// Words that may follow an employer's name and still mean the same employer.
const TAIL = new Set("india pvt private ltd limited inc llc llp corp corporation co technologies technology solutions software labs global services consulting digital us usi research".split(" "));

const words = (/** @type {unknown} */ s) => String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

function trimTail(/** @type {string[]} */ list) {
  const out = [...list];
  while (out.length > 1 && TAIL.has(out[out.length - 1])) out.pop();
  return out;
}

/** The employer without a "(through Agency)" suffix. @param {string} company */
export function employerName(company) {
  return String(company ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

/** Same employer, allowing "Wipro Limited" for "Wipro" but not "Bain Capital" for "Bain & Company". */
export function sameEmployer(/** @type {string} */ a, /** @type {string} */ b) {
  const x = trimTail(words(employerName(a)));
  const y = trimTail(words(employerName(b)));
  return x.length > 0 && x.join(" ") === y.join(" ");
}

/** Split a result card into its fields. @param {string} text */
export function parseCard(text) {
  const lines = String(text ?? "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const field = (/** @type {string} */ k) => lines.find((l) => l.startsWith(`${k}:`))?.slice(k.length + 1).trim() ?? "";
  const name = (lines[0] ?? "").split("•")[0].trim();
  const rest = lines.slice(1).filter((l) => !/^•|^\d(?:st|nd|rd)\+?$|^(connect|follow|message|pending|view .*)$|^(current|past|education|skills|summary):|mutual connection|followers$/i.test(l));
  return { name, headline: rest[0] ?? "", location: rest[1] ?? "", current: field("Current"), past: field("Past") };
}

/** Employer named after the last " at " or "@" of one headline part. */
function employerIn(/** @type {string} */ part) {
  const m = /(?:^|\s)(?:at|@)\s*(?!.*(?:\sat\s|@))(.+)$/i.exec(part);
  return m ? m[1].split(/[,|(]| - | – /)[0].trim() : "";
}

/** Does the card say this person works at `company` now? @param {{headline: string, current: string}} card @param {string} company */
export function worksAt(card, company) {
  if (card.current) return sameEmployer(employerIn(card.current), company);
  return card.headline.split(/[|•·]/).some((part) => !/\b(ex|former(?:ly)?|previously|past)\b/i.test(part) && sameEmployer(employerIn(part), company));
}

const NOT_ASKABLE = /\b(recruit\w*|talent|sourcer|staffing|human resources|hr|founder|owner|partner|president|managing director)\b/i;
const TECH = /\b(engineer|developer|software|sde|programmer|devops|sre|data|cloud|sap|ai|ml|full.?stack|architect|technolog\w*)\b/i;
const OTHER_TRADE = /\b(civil|mechanical|electrical|chemical|sales|marketing)\b/i;

function mentions(/** @type {string} */ text, /** @type {string} */ name) {
  const n = words(name).join(" ");
  return n.length > 3 && ` ${words(text).join(" ")} `.includes(` ${n} `);
}

/**
 * @param {{ search: string, linkedin: string, text: string }[]} cards
 * @param {{ company: string, role: string, location?: string }} app
 * @param {Candidate} me
 * @param {Set<string>} exclude LinkedIn keys to leave out
 */
export function rankPeople(cards, app, me, exclude = new Set()) {
  const lanes = detectDomains(app.role);
  const cities = [me.city, ...String(app.location ?? "").split(/[,/]/)].map((c) => c.trim()).filter((c) => c.length > 3 && !/^(india|remote)$/i.test(c));
  const byKey = new Map();
  for (const raw of cards) {
    const key = linkedinProfileKey(raw.linkedin);
    if (!key || exclude.has(key)) continue;
    const card = parseCard(raw.text);
    const title = `${card.headline} ${card.current}`;
    if (!card.name || /^linkedin member$/i.test(card.name) || !worksAt(card, app.company)) continue;
    const level = detectSeniority(card.current || card.headline);
    if (level === "exec" || level === "intern" || NOT_ASKABLE.test(title) || OTHER_TRADE.test(title)) continue;
    const college = me.colleges.find((c) => mentions(raw.text, c));
    if (!TECH.test(title) && !college) continue;
    const why = [];
    let score = 0;
    const employer = me.employers.find((e) => mentions(raw.text, e));
    if (college) { score += 4; why.push(`Also studied at ${college}`); }
    if (employer) { score += 4; why.push(`Also worked at ${employer}`); }
    if (lanes.some((lane) => detectDomains(title).includes(lane))) { score += 3; why.push("Does similar work to this job"); }
    const city = cities.find((c) => mentions(card.location, c));
    if (city) { score += 2; why.push(`Based in ${city}`); }
    if (level === "senior" || level === "mid" || level === "lead") score += 1;
    if (/\bmanager\b/i.test(title)) score -= 1;
    if (!why.length) why.push(`Works in tech at ${employerName(app.company)}`);
    const prev = byKey.get(key);
    if (!prev || prev.score < score) byKey.set(key, { ...card, linkedin: `https://www.linkedin.com/in/${key}`, connected: false, why, score });
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score);
}

const firstName = (/** @type {string} */ name) => name.replace(/^(mr|ms|mrs|dr|er)\.?\s+/i, "").split(" ")[0];

/** The candidate's own note for everyone, within LinkedIn's free limit of 200 characters. It names no job and asks for nothing.
 * @param {string} name @param {Candidate} me */
function connectionNote(name, me) {
  const fill = (/** @type {string} */ template) => template.replaceAll("{first_name}", firstName(name));
  const own = fill(me.note);
  return own && own.length <= 200 ? own : fill(`Hi {first_name}, I'm ${me.name}. I came across your profile and would like to connect.`);
}

/**
 * The message is for after they accept the connection note.
 * @param {{ name: string, connected: boolean }} person
 * @param {{ company: string, role: string, status: string }} app
 * @param {{ me: Candidate, facts: { url: string, jobId: string, keywords: string[] } }} ctx
 */
export function draftMessages(person, app, { me, facts }) {
  const company = employerName(app.company);
  const hi = `Hi ${firstName(person.name)}`;
  const applied = /^(applied|responded|assessment|interview)$/i.test(app.status);
  const hello = person.connected ? `${hi}, hope you're doing well.` : `${hi}, thanks for connecting.`;
  const message = referralMessage({
    opening: `${hello} ${applied ? "I've applied" : "I'm planning to apply"} for the ${app.role} role at ${company}${facts.jobId ? ` (Job ID ${facts.jobId})` : ""}.`,
    points: pickPoints(me.pitch.points, app.role, facts.keywords),
    pitch: me.pitch,
    url: facts.url,
  });
  return { note: person.connected ? "" : connectionNote(person.name, me), message };
}

const readText = (/** @type {string} */ file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === "ENOENT") return "";
    throw err;
  }
};

/** @param {string} dataRoot @returns {Candidate} */
export function readCandidate(dataRoot) {
  const profileText = readText(path.join(dataRoot, "config", "profile.yml"));
  const profile = /** @type {any} */ (profileText.trim() ? yaml.load(profileText) : {}) ?? {};
  const cv = readText(path.join(dataRoot, "cv.md"));
  const under = (/** @type {RegExp} */ heading) =>
    cv.split(/^## /m).filter((s) => heading.test(s.split("\n")[0]))
      .flatMap((s) => [...s.matchAll(/^### (.+?)(?:\s+[—–]\s+.*)?$/gm)].map((m) => m[1].trim()));
  return {
    name: String(profile.candidate?.full_name ?? "").trim(),
    city: String(profile.location?.city ?? "").trim(),
    colleges: under(/education/i),
    employers: under(/experience|employment/i),
    note: String(profile.referral_message?.connection_note ?? "").trim(),
    pitch: {
      intro: String(profile.referral_message?.intro ?? "").trim(),
      portfolio: String(profile.candidate?.portfolio_url ?? "").trim(),
      points: backedPoints(profile.referral_message?.points, cv),
    },
  };
}

// Job boards number their own listings, which means nothing to an employee.
const BOARD = /(?:^|\.)(?:foundit\.in|naukri\.com|instahyre\.com|hirist\.\w+|cutshort\.io)$/;

/** The employer's own job ID, from its careers link or stated in the posting. */
function employerJobId(/** @type {string} */ url, /** @type {string} */ report) {
  const inUrl = /[?&](?:jobid|job_id|gh_jid|reqid)=([\w-]+)/i.exec(url)?.[1]
    ?? /greenhouse\.io\/[^/]+\/jobs\/(\d+)/.exec(url)?.[1]
    ?? /myworkdayjobs\.com\/.*_((?:JR|R|REQ)?-?\d[\w-]*)/i.exec(url)?.[1];
  if (inUrl) return inUrl;
  let host = "";
  try { host = new URL(url).hostname; } catch { /* no usable link */ }
  if (BOARD.test(host)) return "";
  return /\b(?:job|req(?:uisition)?)\s*(?:id|number|no\.?|#)\s*[:#]?\**\s*((?=[\w-]*\d)[A-Z0-9][\w-]{3,})/i.exec(report)?.[1] ?? "";
}

/** Posting URL, the employer's job ID and the JD keywords. @param {string} report */
export function reportFacts(report) {
  const url = /^\*\*URL:\*\*\s*(https?:\/\/\S+)/m.exec(report)?.[1] ?? "";
  const line = /^## Keywords extracted\s+(.+)$/m.exec(report)?.[1] ?? "";
  return { url, jobId: employerJobId(url, report), keywords: line.split(",").map((k) => k.trim()).filter(Boolean) };
}

const LEGAL = new Set("india pvt private ltd limited inc llc llp corp corporation co".split(" "));

/**
 * LinkedIn searches to open by hand. The company page comes first: keyword
 * search reads a name like "Material" as an ordinary word, and only the page's
 * People tab lists who really works there.
 * @param {{ role: string, company: string }} app @param {Candidate} me
 * @returns {{ label: string, title: string, query: string, url: string }[]} empty when the employer is not named
 */
export function manualSearches(app, me) {
  const parts = employerName(app.company).split(/\s+/);
  while (parts.length > 1 && LEGAL.has(parts[parts.length - 1].toLowerCase().replace(/[.,]/g, ""))) parts.pop();
  const company = parts.join(" ");
  if (!company || /undisclosed|confidential|unnamed/i.test(company)) return [];
  const lane = detectDomains(app.role).find((d) => d in PEER_TITLE_QUERIES) ?? "fullstack";
  const title = /** @type {Record<string, string[]>} */ (PEER_TITLE_QUERIES)[lane][0];
  const search = (/** @type {string} */ label, /** @type {string} */ kind, /** @type {string} */ query) =>
    ({ label, title, query, url: `https://www.linkedin.com/search/results/${kind}/?keywords=${encodeURIComponent(query)}` });
  return [
    search("Best: open the company page, choose People, then search there for {title}", "companies", company),
    search("People who name the company", "people", `"${company}"`),
    ...(me.colleges[0] ? [search("People from your college", "people", `"${company}" ${me.colleges[0]}`)] : []),
    search("Recruiters, who can pass on your CV", "people", `"${company}" recruiter`),
    search("Posts from people hiring there", "content", `"${company}" hiring ${title}`),
  ];
}

/** @param {{ role: string, company: string }} app @param {Candidate} me */
export function peopleSearches(app, me) {
  const company = employerName(app.company);
  const lane = detectDomains(app.role).find((d) => d in PEER_TITLE_QUERIES) ?? "fullstack";
  const titles = /** @type {Record<string, string[]>} */ (PEER_TITLE_QUERIES)[lane];
  return [
    { id: "role", keywords: `${titles[0]} ${company}` },
    ...(me.colleges[0] ? [{ id: "college", keywords: `${me.colleges[0]} ${company}` }] : []),
    { id: "engineer", keywords: `${titles[1] ?? "Software Engineer"} ${company}` },
  ];
}

/** @returns {Promise<{ ok: boolean, needsLogin?: boolean, error?: string, cards: any[] }>} */
function runSearch(/** @type {string} */ codeRoot, /** @type {object[]} */ searches) {
  const script = path.join(codeRoot, "local", "india-scan", "referral-people.mjs");
  if (!fs.existsSync(script)) return Promise.resolve({ ok: false, cards: [], error: "The people search is not set up. Run: node templates/india-scan/bootstrap.mjs" });
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], { cwd: codeRoot, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let out = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), SEARCH_TIMEOUT_MS);
    child.stdout.on("data", (d) => { out += d; });
    child.on("error", (err) => { clearTimeout(timer); resolve({ ok: false, cards: [], error: err.message }); });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out.trim().split("\n").pop() ?? ""));
      } catch {
        resolve({ ok: false, cards: [], error: "The people search stopped before it finished. Try again." });
      }
    });
    child.stdin.end(JSON.stringify({ searches }));
  });
}

const storeKey = (/** @type {{company: string, role: string}} */ app) => `${words(app.company).join(" ")}|${words(app.role).join(" ")}`;

function readStore(/** @type {string} */ dataRoot) {
  const text = readText(path.join(dataRoot, STORE));
  return /** @type {Record<string, { foundAt: string, people: any[] }>} */ (text.trim() ? JSON.parse(text) : {});
}

/**
 * Saved people for a job plus existing connections, with messages drafted for
 * its current status. Runs no search.
 * @param {string} dataRoot @param {any} app @param {string} report
 */
export function loadReferralPeople(dataRoot, app, report) {
  const me = readCandidate(dataRoot);
  const facts = reportFacts(report);
  const { connections } = parseConnections(readText(path.join(dataRoot, "data", "Connections.csv")));
  const known = connections.filter((c) => sameEmployer(c.company, app.company)).map((c) => ({
    name: c.name, headline: c.title, location: "", current: "", linkedin: c.linkedin, connected: true, score: 100,
    why: ["Already your connection"],
  }));
  const saved = readStore(dataRoot)[storeKey(app)];
  const knownKeys = new Set(connections.map((c) => linkedinProfileKey(c.linkedin)));
  const found = (saved?.people ?? []).filter((p) => !knownKeys.has(linkedinProfileKey(p.linkedin)));
  const people = [...known, ...found].slice(0, MAX_PEOPLE + known.length)
    .map((p) => ({ ...p, ...draftMessages(p, app, { me, facts }) }));
  return { foundAt: saved?.foundAt ?? null, people: /** @type {ReferralPerson[]} */ (people), searches: manualSearches(app, me) };
}

/**
 * @param {{ dataRoot: string, codeRoot: string, app: any, report: string, day: string, writeFile: (file: string, data: string) => void, search?: typeof runSearch }} opts
 */
export async function findReferralPeople({ dataRoot, codeRoot, app, report, day, writeFile, search = runSearch }) {
  const me = readCandidate(dataRoot);
  const result = await search(codeRoot, peopleSearches(app, me));
  const people = rankPeople(result.cards ?? [], app, me).slice(0, MAX_PEOPLE);
  // A stopped search keeps whatever an earlier one saved.
  if (people.length || result.ok) {
    const store = readStore(dataRoot);
    store[storeKey(app)] = { foundAt: day, people };
    writeFile(path.join(dataRoot, STORE), `${JSON.stringify(store, null, 2)}\n`);
  }
  return { ...loadReferralPeople(dataRoot, app, report), error: result.ok ? null : result.error ?? "The people search failed." };
}
