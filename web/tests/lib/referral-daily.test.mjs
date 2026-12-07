import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildReferralFunnel,
  pickDailyCompanies,
  parseReferralConnects,
  formatDailySection,
  rebuildDailySection,
  registerSeenSlugs,
  markReferralRow,
} from "../../src/lib/referral-daily.mjs";

describe("referral-daily.mjs", () => {
  it("pickDailyCompanies rotates through funnel", () => {
    const funnel = [
      { company: "A" },
      { company: "B" },
      { company: "C" },
    ];
    const first = pickDailyCompanies(funnel, { companyCursor: 0 }, { perDay: 2 });
    assert.equal(first.companies.map((c) => c.company).join(","), "A,B");
    assert.equal(first.nextCursor, 2);
    const second = pickDailyCompanies(funnel, { companyCursor: 2 }, { perDay: 2 });
    assert.equal(second.companies.map((c) => c.company).join(","), "C,A");
  });

  it("parses and marks rows in connects markdown", () => {
    const sample = `## 2026-12-05

_Focus: Acme #1_

| Status | Name | Title | Company | LinkedIn | Tracker# | Notes |
|--------|------|-------|---------|----------|----------|-------|
| pending | Jane | SWE | Acme | https://www.linkedin.com/in/jane-doe/ | 1 | |
`;
    const { sections } = parseReferralConnects(sample);
    assert.equal(sections.length, 1);
    assert.equal(sections[0].rows[0].name, "Jane");
    assert.equal(sections[0].rows[0].slug, "jane-doe");

    const dataRoot = path.join("/tmp", "referral-connects-test-" + Date.now());
    fs.mkdirSync(path.join(dataRoot, "data"), { recursive: true });
    fs.writeFileSync(path.join(dataRoot, "data", "referral-connects.md"), sample);
    markReferralRow(dataRoot, "https://www.linkedin.com/in/jane-doe/", "invited");
    const after = fs.readFileSync(path.join(dataRoot, "data", "referral-connects.md"), "utf8");
    assert.match(after, /\| invited \| Jane /);
    fs.rmSync(dataRoot, { recursive: true, force: true });
  });

  it("buildReferralFunnel keeps Evaluated ≥ 4.0", () => {
    const apps = [
      { company: "Hi", role: "Eng", score: "4.2/5", status: "Evaluated" },
      { company: "Lo", role: "Eng", score: "3.2/5", status: "Evaluated" },
    ];
    const funnel = buildReferralFunnel(apps, { minScore: 4.0 });
    assert.equal(funnel.length, 1);
    assert.equal(funnel[0].company, "Hi");
  });

  it("rebuildDailySection dedupes by slug", () => {
    const existing = [
      {
        status: "invited",
        name: "Jane",
        title: "SWE",
        company: "Acme",
        linkedin: "https://linkedin.com/in/jane-doe",
        slug: "jane-doe",
      },
    ];
    const body = rebuildDailySection(
      "2026-12-05",
      [{ company: "Acme", trackerNum: 1 }],
      existing,
      [
        {
          name: "Jane",
          linkedin: "https://linkedin.com/in/jane-doe",
          company: "Acme",
        },
        {
          name: "Bob",
          linkedin: "https://linkedin.com/in/bob-smith",
          company: "Acme",
          title: "Dev",
        },
      ],
    );
    assert.match(body, /invited \| Jane/);
    assert.match(body, /pending \| Bob/);
    const { sections } = parseReferralConnects(body);
    assert.equal(sections[0].rows.length, 2);
  });

  it("registerSeenSlugs accumulates", () => {
    const next = registerSeenSlugs(["a"], [{ linkedin: "https://linkedin.com/in/b/" }]);
    assert.ok(next.includes("a"));
    assert.ok(next.includes("b"));
  });
});