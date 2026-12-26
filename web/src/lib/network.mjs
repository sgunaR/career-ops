/**
 * Network relationship tracker — pure parse/serialize for data/network.md.
 *
 * Long-term LinkedIn relationships worth investing in. Connect for real value
 * first; ask for a referral only when the relationship is ready.
 *
 * Table columns (pipe-separated markdown):
 *   # | Added | Name | Company | Type | LinkedIn | Why | Stage | Next | Last touch | Notes
 *
 * Stages are a closed enum. Types reuse the contacto taxonomy so a later sync
 * into data/contacts.tsv stays unambiguous.
 */

import { pickPoints, referralMessage } from "./referral-message.mjs";

export const NETWORK_STAGES = [
  "prospect",
  "requested",
  "connected",
  "warming",
  "trusted",
  "referral-ready",
  "asked",
  "withdrawn",
  "dormant",
];

export const NETWORK_TYPES = [
  "peer",
  "hiring-manager",
  "recruiter",
  "interviewer",
  "internal-referral",
  "other",
];

export const STAGE_LABELS = {
  prospect: "Prospect",
  requested: "Request sent",
  connected: "Connected",
  warming: "Warming",
  trusted: "Trusted",
  "referral-ready": "Referral ready",
  asked: "Asked",
  withdrawn: "Withdrawn",
  dormant: "Dormant",
};

/** Days a LinkedIn connection request can sit unanswered before we suggest withdrawing. */
export const REQUEST_STALE_DAYS = 14;

/** LinkedIn UI where the user withdraws sent invites themselves (we never automate this). */
export const LINKEDIN_SENT_INVITES_URL =
  "https://www.linkedin.com/mynetwork/invitation-manager/sent/";

/** Referral ask is only appropriate once the relationship is ready or already asked. */
export const REFERRAL_STAGES = new Set(["referral-ready", "asked"]);

const HEADER =
  "| # | Added | Name | Company | Type | LinkedIn | Why | Stage | Next | Last touch | Notes |";
const DIVIDER =
  "|---|-------|------|---------|------|----------|-----|-------|------|------------|-------|";

const EMPTY_DOC = `# Network Tracker

Long-term LinkedIn relationships. Connect for real value first; ask for a referral only when ready.

${HEADER}
${DIVIDER}
`;

function cell(v, max) {
  const s = String(v ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\|/g, "/")
    .trim();
  return max ? s.slice(0, max) : s;
}

function isISODate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function daysBetween(from, to) {
  if (!isISODate(from) || !isISODate(to)) return null;
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

/**
 * @param {string} content
 * @param {{ today?: string }} [opts]
 */
export function parseNetwork(content, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : todayISO();
  const people = [];
  const quality = { shortRows: [], invalidStages: [], invalidTypes: [], badDates: [] };

  if (!content || !String(content).trim()) {
    return { people, quality, today, due: [], referralReady: [] };
  }

  for (const raw of String(content).split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (!line.startsWith("|")) continue;
    const parts = line.split("|").slice(1, -1).map((c) => c.trim());
    if (parts.length < 8) continue;
    const first = parts[0];
    if (/^(#|num)$/i.test(first) || /^-+$/.test(first.replace(/\s/g, ""))) continue;

    const n = Number.parseInt(first, 10);
    if (!Number.isInteger(n) || n < 1) {
      quality.shortRows.push(line);
      continue;
    }

    // Support both full 11-col rows and slightly shorter hand edits.
    const [
      , // #
      addedRaw = "",
      name = "",
      company = "",
      typeRaw = "peer",
      linkedin = "",
      why = "",
      stageRaw = "prospect",
      nextRaw = "",
      lastTouchRaw = "",
      ...noteParts
    ] = parts;
    const notes = noteParts.join(" | ").trim();

    if (!name || !company) {
      quality.shortRows.push(line);
      continue;
    }

    const type = String(typeRaw || "peer").toLowerCase();
    if (!NETWORK_TYPES.includes(type)) quality.invalidTypes.push({ n, type: typeRaw });

    const stage = String(stageRaw || "prospect").toLowerCase();
    if (!NETWORK_STAGES.includes(stage)) quality.invalidStages.push({ n, stage: stageRaw });

    const added = isISODate(addedRaw) ? addedRaw : "";
    const next = isISODate(nextRaw) ? nextRaw : "";
    const lastTouch = isISODate(lastTouchRaw) ? lastTouchRaw : "";
    if (addedRaw && !added) quality.badDates.push({ n, field: "added", value: addedRaw });
    if (nextRaw && !next) quality.badDates.push({ n, field: "next", value: nextRaw });
    if (lastTouchRaw && !lastTouch) quality.badDates.push({ n, field: "lastTouch", value: lastTouchRaw });

    const daysUntilNext = next ? daysBetween(today, next) : null;
    const resolvedStage = NETWORK_STAGES.includes(stage) ? stage : "prospect";
    const addedResolved = added || today;
    const pendingSince = lastTouch || addedResolved;
    const daysPending = resolvedStage === "requested" ? daysBetween(pendingSince, today) : null;
    people.push({
      n,
      added: addedResolved,
      name,
      company,
      type: NETWORK_TYPES.includes(type) ? type : "other",
      linkedin,
      why,
      stage: resolvedStage,
      next,
      lastTouch,
      notes,
      daysUntilNext,
      due: daysUntilNext !== null && daysUntilNext <= 0,
      referralReady: REFERRAL_STAGES.has(resolvedStage),
      daysPending,
      stalePending: daysPending !== null && daysPending >= REQUEST_STALE_DAYS,
    });
  }

  people.sort((a, b) => a.n - b.n);
  const due = people.filter((p) => p.due && p.stage !== "dormant" && p.stage !== "asked" && p.stage !== "withdrawn");
  const referralReady = people.filter((p) => p.stage === "referral-ready");
  const pending = people.filter((p) => p.stage === "requested");
  const stalePending = pending.filter((p) => p.stalePending);
  return { people, quality, today, due, referralReady, pending, stalePending };
}

/**
 * @param {Array<Record<string, unknown>>} people
 */
export function serializeNetwork(people) {
  const rows = [...people]
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map((p) => {
      const cells = [
        p.n,
        cell(p.added, 12),
        cell(p.name, 80),
        cell(p.company, 80),
        cell(p.type || "peer", 32),
        cell(p.linkedin, 200),
        cell(p.why, 200),
        cell(p.stage || "prospect", 32),
        cell(p.next, 12),
        cell(p.lastTouch, 12),
        cell(p.notes, 400),
      ];
      return `| ${cells.join(" | ")} |`;
    });
  return `${EMPTY_DOC.split("\n").slice(0, 5).join("\n")}\n${rows.join("\n")}${rows.length ? "\n" : ""}`;
}

export function emptyNetworkDoc() {
  return EMPTY_DOC;
}

/**
 * Apply a patch to one person (by #). Returns null if missing.
 * @param {ReturnType<typeof parseNetwork>["people"]} people
 * @param {number} n
 * @param {Record<string, unknown>} patch
 */
export function patchPerson(people, n, patch) {
  const idx = people.findIndex((p) => p.n === n);
  if (idx < 0) return null;
  const cur = { ...people[idx] };
  if (patch.name != null) cur.name = cell(patch.name, 80);
  if (patch.company != null) cur.company = cell(patch.company, 80);
  if (patch.type != null) {
    const t = String(patch.type).toLowerCase();
    if (!NETWORK_TYPES.includes(t)) throw new Error(`type must be one of: ${NETWORK_TYPES.join(", ")}`);
    cur.type = t;
  }
  if (patch.linkedin != null) cur.linkedin = cell(patch.linkedin, 200);
  if (patch.why != null) cur.why = cell(patch.why, 200);
  if (patch.stage != null) {
    const s = String(patch.stage).toLowerCase();
    if (!NETWORK_STAGES.includes(s)) throw new Error(`stage must be one of: ${NETWORK_STAGES.join(", ")}`);
    cur.stage = s;
  }
  if (patch.next != null) {
    const v = String(patch.next).trim();
    if (v && !isISODate(v)) throw new Error("next must be YYYY-MM-DD");
    cur.next = v;
  }
  if (patch.lastTouch != null) {
    const v = String(patch.lastTouch).trim();
    if (v && !isISODate(v)) throw new Error("lastTouch must be YYYY-MM-DD");
    cur.lastTouch = v;
  }
  if (patch.notes != null) cur.notes = cell(patch.notes, 400);
  if (patch.added != null) {
    const v = String(patch.added).trim();
    if (v && !isISODate(v)) throw new Error("added must be YYYY-MM-DD");
    if (v) cur.added = v;
  }
  const next = [...people];
  next[idx] = cur;
  return next;
}

/**
 * Log a touch: stamp lastTouch, optionally bump stage / next / notes.
 * @param {ReturnType<typeof parseNetwork>["people"]} people
 * @param {number} n
 * @param {{ date?: string, note?: string, next?: string, stage?: string, daysUntilNext?: number }} touch
 * @param {{ today?: string }} [opts]
 */
export function logTouch(people, n, touch, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : isISODate(touch.date) ? touch.date : todayISO();
  const date = isISODate(touch.date) ? touch.date : today;
  const idx = people.findIndex((p) => p.n === n);
  if (idx < 0) return null;
  const cur = { ...people[idx] };
  cur.lastTouch = date;

  if (touch.stage) {
    const s = String(touch.stage).toLowerCase();
    if (!NETWORK_STAGES.includes(s)) throw new Error(`stage must be one of: ${NETWORK_STAGES.join(", ")}`);
    cur.stage = s;
  } else if (cur.stage === "prospect") {
    cur.stage = "connected";
  } else if (cur.stage === "requested") {
    cur.stage = "connected";
  } else if (cur.stage === "connected") {
    cur.stage = "warming";
  }

  if (touch.next != null) {
    const v = String(touch.next).trim();
    if (v && !isISODate(v)) throw new Error("next must be YYYY-MM-DD");
    cur.next = v;
  } else if (Number.isFinite(touch.daysUntilNext)) {
    const days = Math.max(0, Math.trunc(touch.daysUntilNext));
    const base = new Date(`${date}T00:00:00`);
    base.setDate(base.getDate() + days);
    cur.next = todayISO(base);
  } else if (!cur.next || (isISODate(cur.next) && daysBetween(date, cur.next) <= 0)) {
    const base = new Date(`${date}T00:00:00`);
    base.setDate(base.getDate() + 14);
    cur.next = todayISO(base);
  }

  if (touch.note) {
    const stamp = `[${date}] ${cell(touch.note, 200)}`;
    cur.notes = cur.notes ? `${stamp} · ${cur.notes}`.slice(0, 400) : stamp;
  }

  const next = [...people];
  next[idx] = cur;
  return next;
}

/**
 * Mark referral-ready or ask for referral.
 * @param {ReturnType<typeof parseNetwork>["people"]} people
 * @param {number} n
 * @param {"ready"|"asked"} action
 * @param {{ today?: string, note?: string }} [opts]
 */
export function setReferralAction(people, n, action, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : todayISO();
  if (action === "ready") {
    return patchPerson(people, n, { stage: "referral-ready", lastTouch: today });
  }
  if (action === "asked") {
    return logTouch(
      people,
      n,
      {
        date: today,
        stage: "asked",
        note: opts.note || "Asked for referral",
        daysUntilNext: 21,
      },
      { today },
    );
  }
  throw new Error('action must be "ready" or "asked"');
}

/**
 * @param {ReturnType<typeof parseNetwork>["people"]} people
 * @param {Record<string, unknown>} input
 * @param {{ today?: string }} [opts]
 */
export function addPerson(people, input, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : todayISO();
  const name = cell(input.name, 80);
  const company = cell(input.company, 80);
  if (!name || !company) throw new Error("name and company are required");

  const type = String(input.type || "peer").toLowerCase();
  if (!NETWORK_TYPES.includes(type)) throw new Error(`type must be one of: ${NETWORK_TYPES.join(", ")}`);

  const stage = String(input.stage || "prospect").toLowerCase();
  if (!NETWORK_STAGES.includes(stage)) throw new Error(`stage must be one of: ${NETWORK_STAGES.join(", ")}`);

  const nextRaw = input.next != null ? String(input.next).trim() : "";
  if (nextRaw && !isISODate(nextRaw)) throw new Error("next must be YYYY-MM-DD");

  // Dedup by name+company (case-insensitive).
  const key = `${name}\0${company}`.toLowerCase();
  const existing = people.find(
    (p) => `${p.name}\0${p.company}`.toLowerCase() === key,
  );
  if (existing) throw new Error(`already tracking #${existing.n} (${existing.name} @ ${existing.company})`);

  const maxN = people.reduce((m, p) => Math.max(m, p.n), 0);
  const person = {
    n: maxN + 1,
    added: today,
    name,
    company,
    type,
    linkedin: cell(input.linkedin, 200),
    why: cell(input.why, 200),
    stage,
    next: nextRaw,
    lastTouch: "",
    notes: cell(input.notes, 400),
  };
  return [...people, person];
}

/** @param {{name?: string, company?: string} | null | undefined} person @param {import("./referral-message.mjs").ReferralPitch} [pitch] */
export function draftReferralMessage(person, pitch = { intro: "", portfolio: "", points: [] }) {
  const who = person?.name || "there";
  const company = person?.company || "your team";
  return referralMessage({
    opening: `Hi ${who.split(" ")[0]}, hope you're doing well. I'm looking for a role at ${company}.`,
    points: pickPoints(pitch.points, "", []),
    pitch,
  });
}

/**
 * Mark a stale unanswered connection request as withdrawn (tracker only —
 * LinkedIn withdraw still happens in the browser).
 */
export function withdrawRequest(people, n, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : todayISO();
  return logTouch(
    people,
    n,
    {
      date: today,
      stage: "withdrawn",
      note: opts.note || "Withdrew unanswered connection request",
      next: "",
    },
    { today },
  );
}

/** Re-queue someone after a withdraw (fresh prospect). */
export function requeueAfterWithdraw(people, n, opts = {}) {
  const today = isISODate(opts.today) ? opts.today : todayISO();
  return patchPerson(people, n, {
    stage: "prospect",
    lastTouch: today,
    notes: undefined,
  });
}

export { isISODate, todayISO, cell as networkCell, daysBetween };
