/**
 * Local LinkedIn Connections.csv parser for the Network page.
 *
 * Deliberately duplicated (not dynamically imported) from linkedin-join.mjs:
 * Next/Turbopack refuses `import(pathToFileURL(runtimePath))` with
 * "Cannot find module as expression is too dynamic". Keep the column contract
 * identical to LinkedIn's export so both stay interchangeable.
 */

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function isRealDate(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

/** RFC 4180 CSV → rows. */
export function parseCsv(text) {
  const s = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      if (c === "\r" && s[i + 1] === "\n") {
        field += "\n";
        i += 2;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (c === "\r") {
      i++;
      continue;
    }
    if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
      continue;
    }
    field += c;
    i++;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function findHeaderRow(rows) {
  for (let i = 0; i < rows.length; i++) {
    const lower = rows[i].map((c) => c.trim().toLowerCase());
    if (lower.includes("first name") && lower.includes("company")) return i;
  }
  return -1;
}

/** LinkedIn "09 Oct 2026" → { iso, year }. */
export function parseConnectedOn(value) {
  const raw = String(value || "").trim();
  if (!raw) return { raw: "", iso: null, year: null };
  const m = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return { raw, iso: null, year: null };
  const day = Number(m[1]);
  const mon = MONTHS[m[2].toLowerCase()];
  const year = Number(m[3]);
  if (!mon) return { raw, iso: null, year: null };
  const iso = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (!isRealDate(iso)) return { raw, iso: null, year: null };
  return { raw, iso, year };
}

/**
 * @param {string} text
 * @returns {{ connections: Array<{name:string, company:string, title:string, linkedin:string, email:string, connectedOn:string|null, connectedYear:number|null, photoUrl:string}>, quality: object }}
 */
export function parseConnections(text) {
  const quality = { noHeader: false, noCompany: 0, noName: 0, unparsedDates: 0 };
  const rows = parseCsv(text);
  const headerIdx = findHeaderRow(rows);
  if (headerIdx === -1) {
    quality.noHeader = true;
    return { connections: [], quality };
  }

  const header = rows[headerIdx].map((c) => c.trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  const idx = {
    first: col("first name"),
    last: col("last name"),
    url: col("url"),
    email: col("email address"),
    company: col("company"),
    position: col("position"),
    connected: col("connected on"),
  };

  const connections = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const cells = rows[i];
    if (!cells.length || cells.every((c) => !String(c).trim())) continue;
    const get = (k) => (idx[k] !== -1 && cells[idx[k]] != null ? String(cells[idx[k]]).trim() : "");

    const name = [get("first"), get("last")].filter(Boolean).join(" ");
    const company = get("company");
    if (!name) {
      quality.noName++;
      continue;
    }
    // Keep rows even when Company is blank — LinkedIn's UI count includes them;
    // dropping them made the Network page show ~76 while LinkedIn showed ~84.
    if (!company) quality.noCompany++;

    const connected = parseConnectedOn(get("connected"));
    if (connected.raw && !connected.iso) quality.unparsedDates++;

    const linkedin = get("url");
    connections.push({
      name,
      company,
      title: get("position"),
      linkedin,
      email: get("email"),
      connectedOn: connected.iso,
      connectedYear: connected.year,
      photoUrl: linkedinPhotoUrl(linkedin),
    });
  }
  return { connections, quality };
}

/**
 * Best-effort public avatar from the profile slug.
 * LinkedIn's Connections.csv does NOT ship photos — this is a soft lookup with
 * initials as the UI fallback when the image 404s.
 */
export function linkedinPhotoUrl(profileUrl) {
  const m = String(profileUrl || "").match(/linkedin\.com\/in\/([^/?#]+)/i);
  if (!m) return "";
  const slug = decodeURIComponent(m[1]).replace(/\/$/, "");
  if (!slug) return "";
  return `https://unavatar.io/linkedin/${encodeURIComponent(slug)}?fallback=false`;
}

export function secondDegreeSearchUrl(company) {
  const q = encodeURIComponent(String(company || "").trim());
  return `https://www.linkedin.com/search/results/people/?keywords=${q}&network=%5B%22S%22%5D`;
}
