import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot, rootScript, readApplications } from "@/lib/career-ops";
import {
  buildSuggestions,
  buildPeopleSuggestions,
  connectionNurtureRank,
  linkedinProfileKey,
  SUGGESTION_RULES,
  DOMAIN_LANES,
  DOMAIN_LABELS,
} from "@/lib/network-suggest.mjs";
import { parseConnections, secondDegreeSearchUrl, linkedinPhotoUrl } from "@/lib/linkedin-connections.mjs";
import { loadNetwork } from "@/lib/network-server";
import { LINKEDIN_SENT_INVITES_URL, REQUEST_STALE_DAYS } from "@/lib/network.mjs";

function connectionsPath(): string {
  return path.join(careerOpsRoot(), "data", "Connections.csv");
}

function readText(abs: string): string | null {
  try {
    return fs.readFileSync(abs, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

function normalizeCompany(name: string): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseBlacklistCompanies(content: string | null): string[] {
  if (!content) return [];
  const out: string[] = [];
  for (const raw of content.split("\n")) {
    if (!raw.startsWith("|")) continue;
    const cells = raw.split("|").map((c) => c.trim());
    if (cells.length < 3) continue;
    const company = cells[1];
    if (!company || /^(company|#|-+)/i.test(company)) continue;
    const scope = (cells[3] || "company").toLowerCase();
    if (scope && scope !== "company" && scope !== "—") continue;
    out.push(company);
  }
  return out;
}

/** Warm-intro join via the core CLI (same pattern as /api/followups). */
function runLinkedinJoin(): Promise<{
  targets: Array<Record<string, unknown>>;
  matchedConnections: number;
} | null> {
  const script = rootScript("linkedin-join");
  if (!fs.existsSync(script)) return Promise.resolve(null);

  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [script],
      { cwd: careerOpsRoot(), timeout: 20_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, out) => {
        if (err || !out) {
          resolve(null);
          return;
        }
        try {
          const start = out.indexOf("{");
          const j = JSON.parse(out.slice(start));
          resolve({
            targets: Array.isArray(j.targets) ? j.targets : [],
            matchedConnections: Number(j.totals?.matchedConnections ?? 0),
          });
        } catch {
          resolve(null);
        }
      },
    );
  });
}

export async function loadNetworkIntel() {
  const network = loadNetwork();
  const csvPath = connectionsPath();
  const csv = readText(csvPath);
  const apps = readApplications();
  const blacklistPath = path.join(careerOpsRoot(), "data", "blacklist.md");
  const blacklisted = parseBlacklistCompanies(readText(blacklistPath));

  if (!csv) {
    return {
      ok: true,
      network,
      connections: {
        available: false,
        path: "data/Connections.csv",
        hint: "Export from LinkedIn → Settings → Data privacy → Get a copy of your data → Connections, then save as data/Connections.csv",
        total: 0,
        warm: [],
        peers: [],
        all: [],
        domainCounts: Object.fromEntries([...DOMAIN_LANES.map((d) => [d.id, 0]), ["other", 0]]),
        domainLabels: DOMAIN_LABELS,
      },
      suggestions: {
        rules: SUGGESTION_RULES,
        people: [],
        items: buildSuggestions(apps, { blacklisted, max: 18 }),
        domainLabels: DOMAIN_LABELS,
      },
      pending: {
        staleDays: REQUEST_STALE_DAYS,
        sentInvitesUrl: LINKEDIN_SENT_INVITES_URL,
        open: network.pending ?? [],
        stale: network.stalePending ?? [],
      },
    };
  }

  const { connections, quality } = parseConnections(csv);
  const joined = await runLinkedinJoin();

  const warmRows: Array<Record<string, unknown>> = [];
  const warmCompanies = new Set<string>();

  for (const t of joined?.targets || []) {
    const company = String(t.company || "");
    if (company) warmCompanies.add(normalizeCompany(company));
    const matches = Array.isArray(t.connections) ? (t.connections as Array<Record<string, unknown>>) : [];
    for (const c of matches) {
      const nurture = connectionNurtureRank(String(c.title || ""));
      warmRows.push({
        name: c.name,
        company,
        linkedinCompany: c.linkedinCompany || company,
        title: c.title,
        linkedin: c.linkedin,
        connectedOn: c.connectedOn,
        photoUrl: linkedinPhotoUrl(String(c.linkedin || "")),
        matchTier: c.match,
        targetSource: t.source,
        tracker: t.tracker ?? null,
        nurture,
        searchCompany: String(t.secondDegreeSearch || secondDegreeSearchUrl(company)),
      });
    }
  }

  warmRows.sort(
    (a, b) =>
      Number((b.nurture as { rank?: number })?.rank ?? 0) -
        Number((a.nurture as { rank?: number })?.rank ?? 0) ||
      String(a.company).localeCompare(String(b.company)),
  );

  const enrichedAll = connections
    .map((c) => {
      const nurture = connectionNurtureRank(c.title);
      return {
        name: c.name,
        company: c.company,
        title: c.title,
        linkedin: c.linkedin,
        connectedOn: c.connectedOn,
        photoUrl: c.photoUrl || linkedinPhotoUrl(c.linkedin),
        nurture,
        warm: c.company ? warmCompanies.has(normalizeCompany(c.company)) : false,
      };
    })
    .sort((a, b) => {
      // Warm first, then craft peers, then recent connection, then name.
      const warmDelta = Number(b.warm) - Number(a.warm);
      if (warmDelta) return warmDelta;
      const rankDelta = (b.nurture?.rank ?? 0) - (a.nurture?.rank ?? 0);
      if (rankDelta) return rankDelta;
      const dateDelta = String(b.connectedOn || "").localeCompare(String(a.connectedOn || ""));
      if (dateDelta) return dateDelta;
      return String(a.name).localeCompare(String(b.name));
    });

  const peers = enrichedAll.filter((c) => c.nurture?.referralPeer || c.nurture?.band === "peer");

  const domainCounts: Record<string, number> = Object.fromEntries([
    ...DOMAIN_LANES.map((d) => [d.id, 0]),
    ["other", 0],
  ]);
  for (const c of enrichedAll) {
    const id = c.nurture?.domain || "other";
    domainCounts[id] = (domainCounts[id] || 0) + 1;
  }

  const companySuggestions = buildSuggestions(apps, {
    blacklisted,
    warmCompanies: [...warmCompanies],
    max: 18,
  });

  // Suggest must not show already-connected people (those stay on My connections).
  // Named suggest rows = board prospects only; company cards = 2nd-degree search packs.
  const connectedKeys = enrichedAll.map(
    (c) => `${String(c.name || "").trim()}\0${String(c.company || "").trim()}`,
  );
  const connectedLinkedinKeys = enrichedAll
    .map((c) => linkedinProfileKey(String(c.linkedin || "")))
    .filter(Boolean);

  const peopleSuggestions = buildPeopleSuggestions(network.people || [], {
    connectedKeys,
    connectedLinkedinKeys,
    photoUrlFor: (url: string) => linkedinPhotoUrl(url),
    max: 36,
  });

  return {
    ok: true,
    network,
    connections: {
      available: true,
      path: "data/Connections.csv",
      total: connections.length,
      quality,
      matchedTargets: joined?.matchedConnections ?? warmRows.length,
      warm: warmRows,
      peers,
      all: enrichedAll,
      domainCounts,
      domainLabels: DOMAIN_LABELS,
    },
    suggestions: {
      rules: SUGGESTION_RULES,
      people: peopleSuggestions,
      items: companySuggestions,
      domainLabels: DOMAIN_LABELS,
    },
    pending: {
      staleDays: REQUEST_STALE_DAYS,
      sentInvitesUrl: LINKEDIN_SENT_INVITES_URL,
      open: network.pending ?? [],
      stale: network.stalePending ?? [],
    },
  };
}
