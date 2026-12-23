import assert from "node:assert/strict";
import { test } from "node:test";
import { inboxChannelFromUrl } from "../../src/lib/inbox-channel.mjs";

test("inboxChannelFromUrl classifies common sources", () => {
  assert.equal(inboxChannelFromUrl("https://www.linkedin.com/jobs/view/1"), "linkedin");
  assert.equal(inboxChannelFromUrl("https://www.levels.fyi/jobs?jobId=x"), "levels");
  assert.equal(inboxChannelFromUrl("https://www.naukri.com/job-listings-1"), "india");
  assert.equal(inboxChannelFromUrl("https://boards.greenhouse.io/acme/jobs/1"), "ats");
  assert.equal(inboxChannelFromUrl("https://jobs.acme.example/role"), "other");
});