import test from "node:test";
import assert from "node:assert/strict";
import {
  parseConnections,
  parseConnectedOn,
  linkedinPhotoUrl,
} from "../../src/lib/linkedin-connections.mjs";

const SAMPLE = `Notes:
"When exporting your connection data..."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Nithin,Gannarpu,https://www.linkedin.com/in/nithin-gannarpu,,WinWire,Software Design Engineer,09 Oct 2026
Jane,Doe,https://www.linkedin.com/in/jane,,Acme,"Director, Eng",01 Jan 2025
Pat,Kim,https://www.linkedin.com/in/pat-kim,,,Engineer,02 Feb 2024
`;

test("parseConnections skips LinkedIn Notes preamble and reads rows", () => {
  const { connections, quality } = parseConnections(SAMPLE);
  assert.equal(quality.noHeader, false);
  assert.equal(connections.length, 3);
  assert.equal(connections[0].name, "Nithin Gannarpu");
  assert.equal(connections[0].company, "WinWire");
  assert.equal(connections[0].title, "Software Design Engineer");
  assert.equal(connections[1].title, "Director, Eng");
  assert.match(connections[0].photoUrl, /unavatar\.io\/linkedin\/nithin-gannarpu/);
});

test("rows without company are kept so the count matches LinkedIn UI", () => {
  const { connections, quality } = parseConnections(SAMPLE);
  assert.equal(quality.noCompany, 1);
  const pat = connections.find((c) => c.name === "Pat Kim");
  assert.ok(pat);
  assert.equal(pat.company, "");
  assert.equal(pat.title, "Engineer");
});

test("linkedinPhotoUrl extracts the /in/ slug", () => {
  assert.equal(
    linkedinPhotoUrl("https://www.linkedin.com/in/sgunaar/"),
    "https://unavatar.io/linkedin/sgunaar?fallback=false",
  );
  assert.equal(linkedinPhotoUrl(""), "");
});

test("parseConnectedOn handles LinkedIn day-mon-year", () => {
  assert.deepEqual(parseConnectedOn("09 Oct 2026"), {
    raw: "09 Oct 2026",
    iso: "2026-10-09",
    year: 2026,
  });
});
