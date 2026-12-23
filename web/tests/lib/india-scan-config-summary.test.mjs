import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readIndiaScanConfigSummary } from "../../src/lib/india-scan-config-summary.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");

test("readIndiaScanConfigSummary strips wellfound from configured boards", () => {
  const root = ROOT;
  const summary = readIndiaScanConfigSummary(root);
  if (!summary.ok) {
    assert.match(String(summary.error), /missing|Invalid/);
    return;
  }
  assert.ok(summary.implementedBoardCount === 8);
  assert.ok(!summary.boards.includes("wellfound"));
  assert.equal(typeof summary.scrapeModes?.cutshort, "string");
  assert.equal(typeof summary.maxPagesHint, "string");
});