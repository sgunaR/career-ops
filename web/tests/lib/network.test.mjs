import test from "node:test";
import assert from "node:assert/strict";
import {
  parseNetwork,
  serializeNetwork,
  addPerson,
  patchPerson,
  logTouch,
  setReferralAction,
  draftReferralMessage,
  NETWORK_STAGES,
} from "../../src/lib/network.mjs";

const SAMPLE = `# Network Tracker

| # | Added | Name | Company | Type | LinkedIn | Why | Stage | Next | Last touch | Notes |
|---|-------|------|---------|------|----------|-----|-------|------|------------|-------|
| 1 | 2026-11-01 | Jane Doe | Acme | peer | https://linkedin.com/in/jane | CPI mentor | warming | 2026-11-05 | 2026-11-01 | Met at meetup |
| 2 | 2026-11-02 | Sam Lee | Globex | hiring-manager |  | Hiring FS | referral-ready | 2026-11-20 | 2026-11-02 | Strong fit |
`;

test("parseNetwork reads rows and flags due follow-ups", () => {
  const { people, due, referralReady } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  assert.equal(people.length, 2);
  assert.equal(people[0].name, "Jane Doe");
  assert.equal(people[0].due, true);
  assert.equal(people[1].stage, "referral-ready");
  assert.equal(due.length, 1);
  assert.equal(due[0].n, 1);
  assert.equal(referralReady.length, 1);
  assert.equal(referralReady[0].n, 2);
});

test("serializeNetwork round-trips", () => {
  const { people } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  const again = parseNetwork(serializeNetwork(people), { today: "2026-11-07" });
  assert.equal(again.people.length, 2);
  assert.equal(again.people[0].why, "CPI mentor");
  assert.equal(again.people[1].type, "hiring-manager");
});

test("addPerson assigns next # and rejects duplicates", () => {
  const { people } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  const next = addPerson(people, {
    name: "Pat Kim",
    company: "Initech",
    why: "SAP BTP peer",
    linkedin: "https://linkedin.com/in/pat",
  }, { today: "2026-11-07" });
  assert.equal(next.at(-1).n, 3);
  assert.equal(next.at(-1).stage, "prospect");
  assert.throws(
    () => addPerson(next, { name: "Jane Doe", company: "Acme" }),
    /already tracking #1/,
  );
});

test("logTouch advances thin stages and schedules next", () => {
  let { people } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  people = addPerson(people, { name: "New", company: "Co", stage: "prospect" }, { today: "2026-11-07" });
  const n = people.at(-1).n;
  const after = logTouch(people, n, { note: "Sent connection note", daysUntilNext: 7 }, { today: "2026-11-07" });
  const p = after.find((x) => x.n === n);
  assert.equal(p.stage, "connected");
  assert.equal(p.lastTouch, "2026-11-07");
  assert.equal(p.next, "2026-11-14");
  assert.match(p.notes, /\[2026-11-07\] Sent connection note/);
});

test("setReferralAction ready then asked", () => {
  let { people } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  people = setReferralAction(people, 1, "ready", { today: "2026-11-07" });
  assert.equal(people.find((p) => p.n === 1).stage, "referral-ready");
  people = setReferralAction(people, 1, "asked", { today: "2026-11-07", note: "Asked politely" });
  const p = people.find((x) => x.n === 1);
  assert.equal(p.stage, "asked");
  assert.match(p.notes, /Asked politely/);
});

test("patchPerson validates stage enum", () => {
  const { people } = parseNetwork(SAMPLE, { today: "2026-11-07" });
  assert.throws(() => patchPerson(people, 1, { stage: "bestie" }), /stage must be one of/);
  const next = patchPerson(people, 1, { stage: "trusted", next: "2026-12-01" });
  assert.equal(next.find((p) => p.n === 1).stage, "trusted");
  assert.equal(NETWORK_STAGES.includes("trusted"), true);
});

test("draftReferralMessage stays personal and non-spammy", () => {
  const msg = draftReferralMessage({ name: "Jane Doe", company: "Acme" });
  assert.match(msg, /Jane/);
  assert.match(msg, /Acme/);
  assert.match(msg, /grateful for a referral/);
});

test("ENOENT-shaped empty content is an empty list, not an error", () => {
  const empty = parseNetwork("", { today: "2026-11-07" });
  assert.deepEqual(empty.people, []);
  assert.deepEqual(empty.due, []);
});
