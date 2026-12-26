import { test } from "node:test";
import assert from "node:assert/strict";
import { backedPoints, pickPoints } from "../../src/lib/referral-message.mjs";
import { draftMessages, manualSearches, parseCard, peopleSearches, rankPeople, reportFacts, sameEmployer, worksAt } from "../../src/lib/referral-people.mjs";

const me = { name: "Asha Rao", city: "Pune", colleges: ["Northfield Engineering College"], employers: ["Initech"], note: "", pitch: { intro: "3 years of experience", portfolio: "https://asha.example", points: [{ text: "Cut build time 40%", tags: ["react"] }] } };
const app = { company: "Acme & Company", role: "Full Stack Developer", location: "Gurugram, India", status: "Evaluated" };
const card = (name, headline, location, current, extra = "") => `${name} \n • 3rd+\n\n${headline}\n\n${location}\n\nConnect\n\n${current ? `Current: ${current}` : ""}\n${extra}`;
const row = (slug, text, search = "role") => ({ search, linkedin: `https://www.linkedin.com/in/${slug}`, text });

test("an employer matches its legal names and not a different firm that shares a word", () => {
  assert.ok(sameEmployer("Wipro Limited", "Wipro"));
  assert.ok(sameEmployer("Google", "Google India"));
  assert.ok(sameEmployer("Zurich", "Zurich (through Talent500)"));
  assert.ok(!sameEmployer("Bain Capital", "Bain & Company"));
  assert.ok(!sameEmployer("", "Acme"));
});

test("a card is split into name, headline, place and current job", () => {
  assert.deepEqual(parseCard(card("Ravi K", "Engineer @ Acme & Company | Ex-Globex", "Delhi, India", "Engineer at Acme & Company")), {
    name: "Ravi K", headline: "Engineer @ Acme & Company | Ex-Globex", location: "Delhi, India", current: "Engineer at Acme & Company", past: "",
  });
});

test("only people who work there now are kept", () => {
  assert.ok(worksAt({ headline: "Developer", current: "Engineer at Acme & Company" }, app.company));
  assert.ok(!worksAt({ headline: "Engineer at Acme & Company", current: "Engineer at Globex" }, app.company));
  assert.ok(!worksAt({ headline: "SDE at Globex | Ex-Engineer at Acme & Company", current: "" }, app.company));
});

test("shared history and similar work rank first; recruiters, executives and other trades are left out", () => {
  const job = "at Acme & Company";
  const got = rankPeople([
    row("plain", card("Plain P", "Data Engineer", "Chennai, India", `Data Engineer ${job}`)),
    row("same-work", card("Same W", "Full Stack Developer", "Gurugram, Haryana, India", `Engineer ${job}`)),
    row("alum", card("Alum A", "Software Engineer", "Delhi, India", `Software Engineer ${job}`, "Education: Northfield Engineering College"), "college"),
    row("hr", card("H R", "Talent Acquisition", "Pune, India", `Recruiter ${job}`)),
    row("boss", card("B O", "Director of Engineering", "Pune, India", `Director ${job}`)),
    row("mech", card("M E", "Mechanical Engineer", "Pune, India", `Mechanical Engineer ${job}`)),
    row("left", card("L E", "Software Engineer", "Pune, India", "Software Engineer at Globex")),
    row("friend", card("F R", "Software Engineer", "Pune, India", `Software Engineer ${job}`)),
  ], app, me, new Set(["friend"]));
  assert.deepEqual(got.map((p) => p.linkedin.split("/in/")[1]), ["alum", "same-work", "plain"]);
  assert.ok(got[0].why.includes("Also studied at Northfield Engineering College"));
});

test("the connection note is the candidate's own, fits 200 characters and names no job", () => {
  const ctx = { me, facts: { url: "https://acme.example/jobs/1", jobId: "4411", keywords: ["React"] } };
  const note = (own) => draftMessages({ name: "Dr. Ravi K", connected: false }, app, { ...ctx, me: { ...me, note: own } }).note;
  assert.equal(note("Hi {first_name}, I'm Asha."), "Hi Ravi, I'm Asha.");
  for (const own of ["", "x".repeat(201)]) assert.equal(note(own), "Hi Ravi, I'm Asha Rao. I came across your profile and would like to connect.");
});

test("the message names the job and lists results", () => {
  const ctx = { me, facts: { url: "https://acme.example/jobs/1", jobId: "4411", keywords: ["React"] } };
  const { message } = draftMessages({ name: "Ravi K", connected: false }, app, ctx);
  assert.equal(message, `Hi Ravi, thanks for connecting. I'm planning to apply for the Full Stack Developer role at Acme & Company (Job ID 4411). I have 3 years of experience, and I'd be grateful for a referral. My resume is attached.

• Cut build time 40%

Job: https://acme.example/jobs/1
Portfolio: https://asha.example`);
  assert.match(draftMessages({ name: "R", connected: true }, { ...app, status: "Applied" }, ctx).message, /I've applied/);
});

test("the message uses the three closest points, and none with a number the CV lacks", () => {
  const cv = "Cut time from 15–20 minutes, 80,000 rows, 99.2% uptime";
  const points = backedPoints([{ text: "Rows 80,000", tags: ["sql"] }, { text: "Uptime 99.9%", tags: ["devops"] }, { text: "Uptime 99.2%", tags: ["devops"] }, { text: "A", tags: [] }, { text: "15–20 minutes", tags: ["ai"] }], cv);
  assert.deepEqual(points.map((p) => p.text), ["Rows 80,000", "Uptime 99.2%", "A", "15–20 minutes"]);
  assert.deepEqual(pickPoints(points, "AI Engineer", ["DevOps"]), ["15–20 minutes", "Uptime 99.2%", "Rows 80,000"]);
  assert.deepEqual(pickPoints(points, "Maintainer", []), ["Rows 80,000", "Uptime 99.2%", "A"]);
});

test("a job ID is the employer's own, never a job board's", () => {
  const id = (url, body = "") => reportFacts(`**URL:** ${url}\n\n${body}`).jobId;
  assert.equal(id("https://www.acme.example/position/?jobid=113206"), "113206");
  assert.equal(id("https://job-boards.greenhouse.io/acme/jobs/8311914"), "8311914");
  assert.equal(id("https://in.linkedin.com/jobs/view/x-449", "**Job ID:** 3099872"), "3099872");
  assert.equal(id("https://www.foundit.in/job/x-70455337", "Job ID: 158683395"), "");
  assert.equal(id("https://jobs.lever.co/acme/1", "Job number of openings"), "");
});

test("searches to run by hand start at the company page, and need a named employer", () => {
  const got = manualSearches({ company: "VH Consulting India", role: "AI Engineer" }, me);
  assert.match(got[0].url, /search\/results\/companies\/\?keywords=VH%20Consulting$/);
  assert.equal(got[1].query, '"VH Consulting"');
  assert.deepEqual(manualSearches({ company: "Undisclosed AI startup (through Agency)", role: "AI Engineer" }, me), []);
});

test("one job uses at most three searches", () => {
  assert.equal(peopleSearches(app, me).length, 3);
  assert.equal(peopleSearches({ company: "Acme", role: "Clerk" }, { ...me, colleges: [] }).length, 2);
});
