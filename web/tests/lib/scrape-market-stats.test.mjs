import assert from "node:assert/strict";
import test from "node:test";
import {
  computeScrapeMarketStats,
  extractYearsFromPosting,
  INDIA_SCRAPE_PORTALS,
} from "../../src/lib/scrape-market-stats.mjs";

const header =
  "url\tfirst_seen\tportal\ttitle\tcompany\tstatus\tlocation\tfingerprint\tposted_at\ttrust_score\ttrust_flags\tnormalized_company";

test("extractYearsFromPosting reads Naukri slugs and title ranges", () => {
  assert.deepEqual(extractYearsFromPosting({ url: "https://www.naukri.com/...-2-to-4-years-123" }), {
    min: 2,
    max: 4,
    label: "2–4 yrs",
  });
  assert.deepEqual(extractYearsFromPosting({ title: "Engineer (2.5 to 3 years)" }), {
    min: 2.5,
    max: 3,
    label: "2.5–3 yrs",
  });
  assert.deepEqual(extractYearsFromPosting({ title: "3+ years experience" }), {
    min: 3,
    max: null,
    label: "3+ yrs",
  });
  assert.equal(extractYearsFromPosting({ title: "No YOE here" }), null);
});

test("computeScrapeMarketStats tallies India added rows by family and YOE", () => {
  const text = [
    header,
    "https://n.test/1\t2026-10-01\tnaukri\tFull Stack Developer\tAcme\tadded\tHyderabad\t\t2026-10-01\t\t\t",
    "https://n.test/2\t2026-10-02\tnaukri\tSAP CPI Consultant\tBeta\tadded\tHyderabad\t\t2026-10-02\t\t\t",
    "https://n.test/3\t2026-10-03\thirist\tDevOps Engineer\tGamma\tadded\tHyderabad\t\t2026-10-03\t\t\t",
    "https://n.test/4\t2026-10-04\tnaukri\tjunior role\tDelta\tskipped_title\tHyderabad\t\t2026-10-04\t\t\t",
    "https://api.test/9\t2026-10-05\tjobicy-api\tRemote PM\tEcho\tadded\tRemote\t\t2026-10-05\t\t\t",
    "https://n.test/2-to-4-years\t2026-10-06\tnaukri\tAI Engineer\tBeta\tadded\tPune\t\t2026-10-06\t\t\t",
  ].join("\n");

  const stats = computeScrapeMarketStats(text, { lane: "india", status: "added" });
  assert.equal(stats.coverage.analyzed, 4);
  assert.equal(stats.coverage.uniqueAdded, 4);
  assert.ok(stats.roleFamilies.some((row) => row.label === "Full Stack" && row.count >= 1));
  assert.ok(stats.minYears.some((row) => row.label === "2"));
  assert.ok(INDIA_SCRAPE_PORTALS.includes("naukri"));
});