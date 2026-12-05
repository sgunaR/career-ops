import test from "node:test";
import assert from "node:assert/strict";
import {
  boardFromPostingUrl,
  computeAccessBlockStats,
  normalizeAccessReason,
} from "../../src/lib/pipeline-access-stats.mjs";
import { parseInbox } from "../../src/lib/pipeline-table.mjs";

test("normalizeAccessReason maps tracked codes", () => {
  assert.equal(normalizeAccessReason("bot_challenge"), "bot_challenge");
  assert.equal(normalizeAccessReason("parse_failed"), "extract_error");
  assert.equal(normalizeAccessReason("insufficient_content"), null);
});

test("parseInbox reads access: and legacy unreadable:", () => {
  const url = "https://in.indeed.com/viewjob?jk=abc";
  const [row] = parseInbox(
    `- [ ] ${url} | Co | Role | unreadable: extract_error | access: extract_error`,
  );
  assert.equal(row.accessBlock, "extract_error");
});

test("computeAccessBlockStats groups by board", () => {
  const stats = computeAccessBlockStats([
    { url: "https://www.naukri.com/job-listings-x", accessBlock: "extract_error" },
    { url: "https://himalayas.app/companies/x/jobs/y", accessBlock: "bot_challenge" },
    { url: "https://www.naukri.com/job-listings-y", accessBlock: "extract_error" },
  ]);
  assert.equal(stats.totals.extract_error, 2);
  assert.equal(stats.totals.bot_challenge, 1);
  const naukri = stats.boards.find((b) => b.board === "naukri");
  assert.equal(naukri?.extract_error, 2);
  assert.equal(boardFromPostingUrl("https://www.instahyre.com/job-1"), "instahyre");
});