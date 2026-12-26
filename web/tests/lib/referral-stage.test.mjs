import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRoute, referralMoveArgs, shownStatus, withReferralMove } from "../../src/lib/referral-stage.mjs";
import { applySavedStatus, saveStatus } from "../../src/lib/pipeline-status.mjs";

const day = "2026-12-26";
const row = (status, notes = "") => ({ n: "1", company: "A", role: "B", date: "", report: "", status, notes });

test("all four routes are labels and never put a row under Referral asked", () => {
  for (const route of ["Refer first", "Apply + refer", "Apply directly", "Do not apply"]) {
    assert.equal(applyRoute(`x; Route: ${route}`), route);
    assert.equal(shownStatus(row("Evaluated", `Route: ${route}`)), "Evaluated");
    assert.equal(shownStatus(row("Applied", `Route: ${route}`)), "Applied");
  }
  assert.equal(applyRoute("Route: Something else"), null);
});

test("an asked row reads Referral asked only while Evaluated", () => {
  const notes = "x; Referral asked 2026-12-26";
  assert.equal(shownStatus(row("Evaluated", notes)), "Referral asked");
  assert.equal(shownStatus(row("Applied", notes)), "Applied");
  assert.equal(shownStatus(row("Interview", notes)), "Interview");
  assert.equal(shownStatus(row("SKIP", notes)), "SKIP");
});

test("each move writes the canonical status and the ask", () => {
  assert.deepEqual(referralMoveArgs(row("Evaluated"), "Referral asked", day), ["--keep-status", "--note", `Referral asked ${day}`]);
  const asked = row("Evaluated", `Referral asked ${day}`);
  assert.deepEqual(referralMoveArgs(asked, "Applied", day), ["Applied"]);
  assert.deepEqual(referralMoveArgs(asked, "Discarded", day), ["Discarded"]);
  assert.deepEqual(referralMoveArgs(asked, "Evaluated", day), ["--keep-status", "--note", "Referral not asked", "--replace-note", `Referral asked ${day}`]);
  assert.deepEqual(referralMoveArgs(row("Evaluated", "Referral not asked"), "Referral asked", day),
    ["--keep-status", "--note", `Referral asked ${day}`, "--replace-note", "Referral not asked"]);
  assert.equal(referralMoveArgs(asked, "Referral asked", day), null);
});

test("a referral move is saved through the referrals route, and other moves through status", async () => {
  const calls = [];
  const request = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([url, body]);
    return new Response(JSON.stringify({ ok: true, status: body.to ?? body.status }));
  };
  assert.equal((await saveStatus("1", "Referral asked", "Applied", request)).status, "Applied");
  await saveStatus("1", "Evaluated", "Discarded", request);
  assert.deepEqual(calls, [
    ["/api/referrals", { action: "move", n: "1", from: "Referral asked", to: "Applied" }],
    ["/api/status", { n: "1", status: "Discarded", expectStatus: "Evaluated" }],
  ]);
});

test("a saved move shows at once with a canonical status underneath", () => {
  const [moved] = applySavedStatus([row("Evaluated", "x")], { key: JSON.stringify(["1", "A", "B", "", ""]), status: "Referral asked" });
  assert.equal(moved.status, "Evaluated");
  assert.equal(shownStatus(moved), "Referral asked");
  assert.equal(shownStatus(withReferralMove(moved, "Evaluated")), "Evaluated");
});
