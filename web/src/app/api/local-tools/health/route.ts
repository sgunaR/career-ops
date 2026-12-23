import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { careerOpsRoot } from "@/lib/career-ops";
import { getAtsCoverage } from "@/lib/ats-coverage.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** India Playwright canaries (~1 min) or ATS audit (can be several minutes). */
export const maxDuration = 600;

type BoardStatus =
  | "live"
  | "empty"
  | "broken"
  | "warn"
  | "skipped"
  | "login"
  | "challenge"
  | "planned"
  | "off"
  | "unchecked"
  | "unknown";

type BoardRow = {
  name: string;
  status: BoardStatus;
  detail: string;
  lane: "india" | "ats";
};

type Group = { id: string; label: string; hint: string; boards: BoardRow[] };

type HealthLane = "india" | "ats";

type AuditPortalRow = {
  name: string;
  provider: string;
  verdict: string;
  count: number | null;
  detail: string;
  careers_url?: string;
};

function runNode(script: string, args: string[], timeoutMs: number): Promise<string> {
  const root = careerOpsRoot();
  return new Promise((resolve) => {
    execFile(
      "node",
      [script, ...args],
      { cwd: root, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 },
      (_e, out) => resolve(out || ""),
    );
  });
}

function parseIndiaStdout(stdout: string): BoardRow[] {
  const rows: BoardRow[] = [];
  for (const line of stdout.split("\n")) {
    const m = line.match(/^\s*(✅|🟡|❌|⏳|⏭)\s+(\S+)\s+—\s+(.*)$/);
    if (!m) continue;
    const icon = m[1];
    const detail = m[3].trim();
    let status: BoardStatus = "unknown";
    if (icon === "✅") status = "live";
    else if (icon === "❌") status = "broken";
    else if (icon === "⏳") status = "planned";
    else if (icon === "⏭") status = "skipped";
    else if (icon === "🟡") {
      const d = detail.toLowerCase();
      if (d.includes("login")) status = "login";
      else if (d.includes("challenge") || d.includes("bot") || d.includes("auth")) status = "challenge";
      else status = "empty";
    }
    rows.push({ name: m[2].trim(), status, detail, lane: "india" });
  }
  return rows;
}

function auditPortalToRow(r: AuditPortalRow): BoardRow {
  const prov = r.provider ? `${r.provider}: ` : "";
  let status: BoardStatus = "unknown";
  switch (r.verdict) {
    case "ok":
      status = "live";
      break;
    case "empty":
      status = "empty";
      break;
    case "small":
      status = "warn";
      break;
    case "no-provider":
    case "error":
      status = "broken";
      break;
    default:
      status = "warn";
  }
  return {
    name: r.name,
    status,
    detail: `${prov}${r.detail}`,
    lane: "ats",
  };
}

function resolveLane(raw: string | null): HealthLane {
  if (raw === "india") return "india";
  // `outside` was the old careers-tab lane; map it to ATS monitoring.
  return "ats";
}

/**
 * Board health, one lane at a time:
 *   ?lane=india → local/india-scan/health.mjs
 *   ?lane=ats   → audit-portals.mjs --json (tracked_companies + job_boards in portals.yml)
 */
export async function GET(req: NextRequest) {
  const lane = resolveLane(req.nextUrl.searchParams.get("lane"));
  const root = careerOpsRoot();

  if (lane === "india") {
    const indiaHealth = path.join(root, "local", "india-scan", "health.mjs");
    const indiaAvailable = fs.existsSync(indiaHealth);
    const boards = indiaAvailable ? parseIndiaStdout(await runNode(indiaHealth, [], 240_000)) : [];
    return Response.json({
      available: indiaAvailable,
      lane,
      indiaAvailable,
      portalsAvailable: false,
      portalsConfigured: false,
      levelsSeedCompanies: null,
      groups: [
        {
          id: "india",
          label: "Indian job boards",
          hint: "Playwright canaries (local/india-scan/health.mjs)",
          boards,
        },
      ] satisfies Group[],
    });
  }

  const auditScript = path.join(root, "audit-portals.mjs");
  const portalsConfigured = fs.existsSync(path.join(root, "portals.yml"));
  const portalsAvailable = fs.existsSync(auditScript);
  const coverage = getAtsCoverage(root);

  if (!portalsAvailable || !portalsConfigured) {
    return Response.json({
      available: false,
      lane,
      indiaAvailable: false,
      portalsAvailable,
      portalsConfigured,
      levelsSeedCompanies: coverage.levelsRegistry,
      coverage,
      groups: [],
    });
  }

  let rows: AuditPortalRow[] = [];
  try {
    const raw = await runNode(auditScript, ["--json"], 540_000);
    const parsed = JSON.parse(raw) as AuditPortalRow[] | { rows: AuditPortalRow[] };
    rows = Array.isArray(parsed) ? parsed : (parsed.rows ?? []);
  } catch {
    rows = [];
  }

  const boards = rows.map(auditPortalToRow);
  const needsAttention = boards.filter((b) => b.status !== "live" && b.status !== "unchecked");
  const healthy = boards.filter((b) => b.status === "live");

  return Response.json({
    available: rows.length > 0,
    lane,
    indiaAvailable: false,
    portalsAvailable,
    portalsConfigured,
    levelsSeedCompanies: coverage.levelsRegistry,
    coverage,
    auditedCount: rows.length,
    groups: [
      {
        id: "attention",
        label: "Needs a look",
        hint: "non-ok verdict from audit-portals.mjs",
        boards: needsAttention,
      },
      {
        id: "healthy",
        label: "Healthy ATS boards",
        hint: "ok verdict — posting counts from a live probe",
        boards: healthy,
      },
    ] satisfies Group[],
  });
}