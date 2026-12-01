import assert from "node:assert/strict";
import test from "node:test";
import { isActivePath } from "../../src/lib/nav-items.ts";

test("Local and Companies do not both highlight on the company directory", () => {
  assert.equal(isActivePath("/local/companies", "/local/companies"), true);
  assert.equal(isActivePath("/local", "/local/companies"), false);
  assert.equal(isActivePath("/local", "/local/careers"), true);
  assert.equal(isActivePath("/local", "/local/india"), true);
  assert.equal(isActivePath("/local", "/local"), true);
});