import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSuggestions,
  buildPeopleSuggestions,
  scoreCompanyForSuggest,
  connectionNurtureRank,
  peopleSearchUrl,
  SUGGESTION_RULES,
} from "../../src/lib/network-suggest.mjs";
import { parseNetwork, withdrawRequest, REQUEST_STALE_DAYS } from "../../src/lib/network.mjs";

test("suggestion rules are documented", () => {
  assert.ok(SUGGESTION_RULES.length >= 6);
  assert.ok(SUGGESTION_RULES.some((r) => r.id === "chrome-session-first"));
  assert.ok(SUGGESTION_RULES.some((r) => r.id === "live-websearch"));
  assert.ok(SUGGESTION_RULES.some((r) => r.id === "not-already-connected"));
  assert.ok(SUGGESTION_RULES.some((r) => r.id === "save-optional"));
  assert.ok(SUGGESTION_RULES.some((r) => r.id === "company-in-funnel"));
});

test("peopleSearchUrl prefers 2nd-degree filter", () => {
  const url = peopleSearchUrl("Acme", "SAP BTP");
  assert.match(url, /linkedin\.com\/search\/results\/people/);
  assert.match(url, /SAP(\+|%20)BTP/);
  assert.match(url, /network=%5B%22S%22%5D/);
});

test("fit floor rejects weak evaluations", () => {
  const low = scoreCompanyForSuggest({ company: "Acme", role: "Full Stack", score: "2.1/5", status: "Evaluated" });
  assert.equal(low.ok, false);
  const high = scoreCompanyForSuggest({ company: "Acme", role: "Full Stack Engineer", score: "4.2/5", status: "Evaluated" });
  assert.equal(high.ok, true);
  assert.ok(high.rules.includes("fit-floor"));
});

test("blacklist and undisclosed employers are skipped", () => {
  assert.equal(
    scoreCompanyForSuggest({ company: "BadCo", score: "4.5/5", status: "Evaluated" }, { blacklisted: new Set(["badco"]) }).ok,
    false,
  );
  assert.equal(scoreCompanyForSuggest({ company: "?", score: "4.5/5", status: "Evaluated" }).ok, false);
});

test("buildSuggestions ranks Applied above bare Evaluated and emits search packs", () => {
  const items = buildSuggestions([
    { company: "Diagrid", role: "Fullstack Software Engineer", score: "4.4/5", status: "Evaluated", n: 4 },
    { company: "OpenGov", role: "Software Engineer II", score: "4.2/5", status: "Applied", n: 1 },
    { company: "ZeeNovo", role: "Full-Stack", score: "3.5/5", status: "SKIP", n: 7 },
  ]);
  assert.ok(items.length >= 2);
  assert.equal(items[0].company, "OpenGov");
  assert.ok(items[0].searches.length >= 1);
  assert.ok(items.every((i) => i.company !== "ZeeNovo"));
});

test("warm company flips nurture-first copy", () => {
  const items = buildSuggestions(
    [{ company: "Acme", role: "SAP BTP Consultant", score: "4.0/5", status: "Evaluated" }],
    { warmCompanies: ["Acme"] },
  );
  assert.equal(items[0].warm, true);
  assert.match(items[0].why, /already have connections/i);
  assert.match(items[0].why, /don.t re-request/i);
});

test("connectionNurtureRank prefers craft peers over exec cold outreach", () => {
  assert.equal(connectionNurtureRank("SAP BTP Consultant").band, "peer");
  assert.equal(connectionNurtureRank("Chief Technology Officer").band, "exec");
  assert.ok(connectionNurtureRank("Full Stack Engineer").rank > connectionNurtureRank("CEO").rank);
});

test("domain lanes: SAP primary even when AI keywords also appear", () => {
  const sapAi = connectionNurtureRank("SAP BTP Developer — Generative AI Hub / Joule");
  assert.equal(sapAi.domain, "sap");
  assert.ok(sapAi.domains.includes("sap"));
  assert.ok(sapAi.domains.includes("ai"));
  assert.equal(sapAi.referralPeer, true);
});

test("varied JD titles still map to domains + junior/senior referral peers", () => {
  assert.equal(connectionNurtureRank("Integration Consultant").domain, "sap");
  assert.equal(connectionNurtureRank("Junior React Developer").domain, "fullstack");
  assert.equal(connectionNurtureRank("Senior DevOps Engineer").domain, "devops");
  assert.equal(connectionNurtureRank("Application Security Analyst").domain, "security");
  assert.equal(connectionNurtureRank("ML Engineer").domain, "ai");
  assert.equal(connectionNurtureRank("Senior Software Engineer").referralPeer, true);
  assert.equal(connectionNurtureRank("VP Engineering").referralPeer, false);
});

test("buildPeopleSuggestions only keeps open prospects, never already-connected", () => {
  const people = buildPeopleSuggestions(
    [
      {
        name: "Ada Sap",
        company: "Acme",
        stage: "prospect",
        linkedin: "https://www.linkedin.com/in/ada",
        why: "SAP BTP peer at funnel company",
      },
      {
        name: "Already Linked",
        company: "Acme",
        stage: "connected",
        linkedin: "https://www.linkedin.com/in/linked",
        why: "SAP consultant",
      },
      {
        name: "Dup Conn",
        company: "Globex",
        stage: "prospect",
        linkedin: "https://www.linkedin.com/in/dup",
        why: "SAP CPI",
      },
    ],
    {
      connectedLinkedinKeys: ["dup"],
      connectedKeys: [],
      photoUrlFor: (url) => `photo:${url}`,
      max: 10,
    },
  );
  assert.equal(people.length, 1);
  assert.equal(people[0].name, "Ada Sap");
  assert.ok(people[0].photoUrl);
  assert.match(people[0].why, /not connected/i);
});

test("stale pending requests surface after REQUEST_STALE_DAYS", () => {
  const md = `# Network

| # | Added | Name | Company | Type | LinkedIn | Why | Stage | Next | Last touch | Notes |
|---|-------|------|---------|------|----------|-----|-------|------|------------|-------|
| 1 | 2026-10-01 | Pat Kim | Acme | peer |  | sent | requested |  | 2026-10-01 | waiting |
| 2 | 2026-11-05 | Sam Lee | Globex | peer |  | sent | requested |  | 2026-11-05 | fresh |
`;
  const parsed = parseNetwork(md, { today: "2026-11-07" });
  assert.equal(parsed.pending.length, 2);
  assert.equal(parsed.stalePending.length, 1);
  assert.equal(parsed.stalePending[0].name, "Pat Kim");
  assert.ok((parsed.stalePending[0].daysPending ?? 0) >= REQUEST_STALE_DAYS);

  const after = withdrawRequest(parsed.people, 1, { today: "2026-11-07" });
  assert.equal(after.find((p) => p.n === 1).stage, "withdrawn");
});
