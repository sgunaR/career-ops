import assert from "node:assert/strict";
import test from "node:test";
import { isJunkEmployerName, kindLabel, sapLabel } from "../../src/lib/companies-labels.mjs";

test("junk employer names are filtered", () => {
  assert.equal(isJunkEmployerName("? (via Scoutit)"), true);
  assert.equal(isJunkEmployerName("? via Talentien"), true);
  assert.equal(isJunkEmployerName("?"), true);
  assert.equal(isJunkEmployerName("SAP"), false);
  assert.equal(isJunkEmployerName("Premium Client"), false);
});

test("UI labels avoid the word unknown", () => {
  assert.equal(kindLabel("unknown"), "Unclassified");
  assert.equal(sapLabel("unknown"), "Not flagged as SAP partner");
  assert.equal(kindLabel("product"), "Product company");
});