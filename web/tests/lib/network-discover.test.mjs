import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDdgLinkedInPeople,
  resolveSearchHref,
  splitLinkedInResultTitle,
  buildPeerSearchQuery,
  discoverConnectablePeople,
  enrichPastedLinkedInUrls,
} from "../../src/lib/network-discover.mjs";

test("resolveSearchHref unwraps DDG redirects", () => {
  const target = "https://www.linkedin.com/in/ada-lovelace";
  const wrapped = `https://duckduckgo.com/l/?uddg=${encodeURIComponent(target)}`;
  assert.equal(resolveSearchHref(wrapped), target);
  assert.equal(resolveSearchHref(target), target);
});

test("parseDdgLinkedInPeople extracts /in/ profiles only", () => {
  const html = `
    <a class="result__a" href="https://duckduckgo.com/l/?uddg=${encodeURIComponent("https://www.linkedin.com/in/ada-sap")}">Ada Sap - SAP CPI Consultant - Acme | LinkedIn</a>
    <a class="result__snippet">SAP Integration at Acme</a>
    <a class="result__a" href="https://www.linkedin.com/company/acme">Acme | LinkedIn</a>
    <a class="result__a" href="https://www.linkedin.com/in/big-boss">Big Boss - VP Engineering - Acme | LinkedIn</a>
  `;
  const hits = parseDdgLinkedInPeople(html);
  assert.ok(hits.some((h) => /ada-sap/.test(h.url)));
  assert.ok(!hits.some((h) => /company/.test(h.url)));
});

test("splitLinkedInResultTitle parses name and headline", () => {
  const p = splitLinkedInResultTitle("Ada Sap - SAP CPI Consultant - Acme | LinkedIn");
  assert.equal(p.name, "Ada Sap");
  assert.equal(p.headline, "SAP CPI Consultant");
  assert.equal(p.companyHint, "Acme");
});

test("buildPeerSearchQuery scopes to linkedin profiles", () => {
  const q = buildPeerSearchQuery("Acme", "sap");
  assert.match(q, /site:linkedin\.com\/in/);
  assert.match(q, /Acme/);
  assert.match(q, /SAP/);
});

test("discoverConnectablePeople uses live fetch, skips connected, skips execs", async () => {
  const html = `
    <a class="result__a" href="https://www.linkedin.com/in/new-peer">New Peer - SAP BTP Consultant - Acme | LinkedIn</a>
    <a class="result__a" href="https://www.linkedin.com/in/already">Already - SAP CPI - Acme | LinkedIn</a>
    <a class="result__a" href="https://www.linkedin.com/in/vp-person">VP Person - VP Engineering - Acme | LinkedIn</a>
  `;
  const live = await discoverConnectablePeople({
    companies: [{ company: "Acme", primaryDomain: "sap", domains: ["sap"] }],
    domain: "sap",
    connectedLinkedinKeys: ["already"],
    fetchImpl: async () =>
      ({
        ok: true,
        status: 200,
        text: async () => html,
        json: async () => ({ web: { results: [] }, organic_results: [] }),
      }),
  });
  assert.equal(live.ok, true);
  assert.equal(live.source, "live-websearch");
  assert.equal(live.people.length, 1);
  assert.equal(live.people[0].name, "New Peer");
  assert.ok(live.people[0].photoUrl);
  assert.equal(live.people[0].source, "live-websearch");
});

test("enrichPastedLinkedInUrls fetches photo URLs and skips connected", () => {
  const out = enrichPastedLinkedInUrls(
    "see https://www.linkedin.com/in/ada-sap and https://linkedin.com/in/already-here/",
    { connectedLinkedinKeys: ["already-here"], domain: "sap", companyHint: "Acme" },
  );
  assert.equal(out.people.length, 1);
  assert.equal(out.people[0].name.includes("Ada") || out.people[0].linkedin.includes("ada-sap"), true);
  assert.ok(out.people[0].photoUrl);
  assert.equal(out.people[0].source, "live-paste");
});
