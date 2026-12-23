import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import {
  INDIA_BOARDS,
  type LocalToolAction,
  type LocalToolsStatus,
} from "@/lib/local-tools-shared";

export type { LocalToolAction, LocalToolsStatus } from "@/lib/local-tools-shared";
export { INDIA_BOARDS } from "@/lib/local-tools-shared";

/**
 * Pull-safe bridge to machine-local scripts under gitignored `local/`.
 * Upstream Explore stays reverse-ATS-only; this surfaces India-scan + wrappers
 * without patching scan.mjs. Prefer NEW files here so git pull rarely conflicts.
 */

function exists(rel: string): boolean {
  try {
    return fs.existsSync(path.join(careerOpsRoot(), rel));
  } catch {
    return false;
  }
}

/** Stable CLI paths: root stub or canonical subfolder script. */
function localScript(name: string, subdir: "maintenance" | "scanners"): string | null {
  const root = careerOpsRoot();
  const candidates = [path.join(root, "local", name), path.join(root, "local", subdir, name)];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function getLocalToolsStatus(): LocalToolsStatus {
  const indiaScan = exists("local/india-scan/run.mjs");
  return {
    available:
      indiaScan ||
      exists("local/scan-companies.mjs") ||
      exists("local/scan-career.mjs") ||
      exists("scan-ats-full.mjs") ||
      exists("local/harvest-companies.mjs") ||
      exists("templates/india-scan/bootstrap.mjs"),
    root: careerOpsRoot(),
    indiaScan,
    indiaConfig: exists("local/india-scan/config.yml"),
    scanAll: exists("scan.mjs"),
    scanCompanies: Boolean(localScript("scan-companies.mjs", "scanners")),
    scanCareer: Boolean(localScript("scan-career.mjs", "scanners")),
    scanAtsFull: exists("scan-ats-full.mjs"),
    companyFunded: exists("company-funded.mjs"),
    harvestCompanies: Boolean(localScript("harvest-companies.mjs", "scanners")),
    resetInbox: Boolean(localScript("reset-scan-inbox.mjs", "maintenance")),
    resetEvaluations: Boolean(localScript("reset-evaluations.mjs", "maintenance")),
    resetAll: Boolean(localScript("reset-all.mjs", "maintenance")),
    cleanLiveness: Boolean(localScript("clean-liveness-temps.mjs", "maintenance")),
    bootstrap: exists("templates/india-scan/bootstrap.mjs"),
    bootstrapLocal: exists("templates/local/bootstrap.mjs"),
    bootstrapLocalReset: exists("templates/local-reset/bootstrap.mjs"),
    boards: INDIA_BOARDS,
  };
}

export type RunRequest = {
  action: LocalToolAction;
  board?: string;
  boards?: string[];
  companies?: string[];
  maxPages?: number;
  dryRun?: boolean;
  /** harvest-companies: skip sightings, only AI-classify existing unknowns */
  aiOnly?: boolean;
  /** harvest-companies: Config-page / CAREER_OPS_CLI id (claude, cursor, opencode, …) */
  cli?: string;
  /** Required for destructive resets */
  confirm?: boolean;
  pipelineOnly?: boolean;
  historyOnly?: boolean;
  runsOnly?: boolean;
  livenessOnly?: boolean;
  alsoPortalHealth?: boolean;
  reportsOnly?: boolean;
  trackerOnly?: boolean;
  alsoTrackerAdditions?: boolean;
  alsoOutput?: boolean;
  keepOutput?: boolean;
  keepTrackerAdditions?: boolean;
};

function assertBoard(name: string): string {
  const b = name.trim().toLowerCase();
  if (!(INDIA_BOARDS as readonly string[]).includes(b)) {
    throw new Error(`Unknown India board: ${name}`);
  }
  return b;
}

function resetArgv(req: RunRequest): string[] {
  if (req.dryRun) return ["--dry-run"];
  if (!req.confirm) {
    throw new Error("Destructive reset requires confirm: true or dryRun: true");
  }
  return ["--yes"];
}

function sanitizeCompany(name: string): string {
  const s = name.trim();
  if (!s || s.length > 80 || /[\r\n\0]/.test(s) || s.startsWith("-")) {
    throw new Error(`Invalid company name: ${JSON.stringify(name)}`);
  }
  return s;
}

/**
 * Build an allowlisted `node <script> …` argv (script path absolute).
 * Never accepts free-form shell input.
 */
export function buildLocalToolCommand(req: RunRequest): { script: string; args: string[]; label: string } {
  const root = careerOpsRoot();
  const status = getLocalToolsStatus();
  const maxPages =
    typeof req.maxPages === "number" && Number.isInteger(req.maxPages) && req.maxPages >= 1 && req.maxPages <= 20
      ? req.maxPages
      : 1;

  switch (req.action) {
    case "bootstrap-local": {
      if (!status.bootstrapLocal) {
        throw new Error("templates/local/bootstrap.mjs not found — pull latest career-ops");
      }
      return {
        script: path.join(root, "templates/local/bootstrap.mjs"),
        args: [],
        label: "Bootstrap local/ workspace + data scan files",
      };
    }
    case "bootstrap-india": {
      if (!status.bootstrap) throw new Error("templates/india-scan/bootstrap.mjs not found");
      return {
        script: path.join(root, "templates/india-scan/bootstrap.mjs"),
        args: [],
        label: "Bootstrap india-scan → local/",
      };
    }
    case "india-health": {
      if (!status.indiaScan) throw new Error("local/india-scan not installed — run Bootstrap first");
      const script = path.join(root, "local/india-scan/run.mjs");
      const args = ["--health"];
      if (req.board) args.push("--board", assertBoard(req.board));
      return { script, args, label: "India scan health" };
    }
    case "india-login": {
      if (!status.indiaScan) throw new Error("local/india-scan not installed — run Bootstrap first");
      if (!req.board) throw new Error("india-login requires board");
      return {
        script: path.join(root, "local/india-scan/run.mjs"),
        args: ["--login", assertBoard(req.board)],
        label: `India login: ${req.board}`,
      };
    }
    case "india-scan": {
      if (!status.indiaScan) throw new Error("local/india-scan not installed — run Bootstrap first");
      const script = path.join(root, "local/india-scan/run.mjs");
      const args: string[] = ["--max-pages", String(maxPages)];
      if (req.dryRun) args.push("--dry-run");
      const list = (req.boards?.length ? req.boards : req.board ? [req.board] : []).map(assertBoard);
      const fullSweep =
        list.length === INDIA_BOARDS.length && INDIA_BOARDS.every((b) => list.includes(b));
      if (list.length === 0) args.push("--board", "naukri");
      else if (fullSweep) args.push("--all");
      else if (list.length === 1) args.push("--board", list[0]);
      else args.push("--boards", list.join(","));
      return {
        script,
        args,
        label: `India scan: ${list.length ? list.join(",") : "naukri"}`,
      };
    }
    case "scan-all": {
      const orchestrator = path.join(root, "batch/levels-ats-scan.mjs");
      const core = path.join(root, "scan.mjs");
      const useLevels = fs.existsSync(orchestrator);
      const script = useLevels ? orchestrator : core;
      if (!fs.existsSync(script)) throw new Error("scan.mjs missing");
      const args: string[] = [];
      if (useLevels && req.dryRun) args.push("--skip-discover");
      if (req.dryRun) args.push("--dry-run");
      return {
        script,
        args,
        label: useLevels ? "npm run scan (discover + portals)" : "npm-equivalent scan (all portals.yml)",
      };
    }
    case "scan-companies": {
      if (!status.scanCompanies) throw new Error("local/scan-companies.mjs missing");
      const companies = (req.companies ?? []).map(sanitizeCompany);
      if (!companies.length) throw new Error("scan-companies needs at least one company");
      const args = [companies.join(",")];
      if (req.dryRun) args.push("--dry-run");
      return {
        script: localScript("scan-companies.mjs", "scanners")!,
        args,
        label: `Scan companies: ${companies.join(", ")}`,
      };
    }
    case "scan-career": {
      if (!status.scanCareer) throw new Error("local/scan-career.mjs missing");
      const company = sanitizeCompany((req.companies?.[0] || req.board || "SAP").toString());
      const args = ["--company", company, "--max-pages", String(maxPages)];
      if (req.dryRun) args.push("--dry-run");
      return {
        script: localScript("scan-career.mjs", "scanners")!,
        args,
        label: `Career page scan: ${company}`,
      };
    }
    case "scan-yc": {
      if (!status.scanAtsFull) throw new Error("scan-ats-full.mjs missing");
      const args = ["--seeds", "yc", "--since", "7"];
      if (req.dryRun) args.push("--dry-run");
      return {
        script: path.join(root, "scan-ats-full.mjs"),
        args,
        label: "Startup dir: YC portfolio → ATS (7d)",
      };
    }
    case "scan-seeds": {
      if (!status.scanAtsFull) throw new Error("scan-ats-full.mjs missing");
      const args = ["--seeds", "yc,a16z", "--since", "7"];
      if (req.dryRun) args.push("--dry-run");
      return {
        script: path.join(root, "scan-ats-full.mjs"),
        args,
        label: "Startup dir: YC + a16z portfolios → ATS (7d)",
      };
    }
    case "company-funded": {
      if (!status.companyFunded) throw new Error("company-funded.mjs missing");
      const args = ["--limit", "25", "--months", "6"];
      if (req.dryRun) args.push("--dry-run");
      return {
        script: path.join(root, "company-funded.mjs"),
        args,
        label: "Startup dir: recently funded companies (review list)",
      };
    }
    case "harvest-companies": {
      if (!status.harvestCompanies) throw new Error("local/harvest-companies.mjs missing");
      const args = [];
      if (req.dryRun) args.push("--dry-run");
      if (req.aiOnly) args.push("--ai-only");
      const cli = typeof req.cli === "string" ? req.cli.trim().toLowerCase() : "";
      if (cli && !/^[a-z0-9_-]{1,32}$/.test(cli)) {
        throw new Error(`Invalid cli id: ${JSON.stringify(req.cli)}`);
      }
      if (cli) args.push("--cli", cli);
      const cliLabel = cli || process.env.CAREER_OPS_CLI || "configured CLI";
      return {
        script: localScript("harvest-companies.mjs", "scanners")!,
        args,
        label: req.aiOnly
          ? `Classify unknowns with AI (${cliLabel})`
          : `Refresh company directory (heuristics + AI via ${cliLabel})`,
      };
    }
    case "levels-search-jobs": {
      const script = path.join(root, "batch/levels-fyi-search-jobs.mjs");
      if (!fs.existsSync(script)) {
        throw new Error("batch/levels-fyi-search-jobs.mjs missing — pull latest career-ops");
      }
      const args: string[] = [];
      if (req.dryRun) args.push("--dry-run");
      if (typeof req.maxPages === "number" && req.maxPages >= 1 && req.maxPages <= 10) {
        args.push("--max-pages", String(req.maxPages));
      }
      return {
        script,
        args,
        label: req.dryRun ? "Preview Levels.fyi job search (config keywords)" : "Levels.fyi job search → company list",
      };
    }
    case "bootstrap-local-reset": {
      if (!status.bootstrapLocalReset) {
        throw new Error("templates/local-reset/bootstrap.mjs not found — pull latest career-ops");
      }
      return {
        script: path.join(root, "templates/local-reset/bootstrap.mjs"),
        args: [],
        label: "Install local reset/cleanup scripts",
      };
    }
    case "reset-inbox": {
      if (!status.resetInbox) {
        throw new Error("local/reset-scan-inbox.mjs missing — open Local → Cleanup and install scripts");
      }
      const args = resetArgv(req);
      if (req.pipelineOnly) args.push("--pipeline-only");
      if (req.historyOnly) args.push("--history-only");
      if (req.runsOnly) args.push("--runs-only");
      if (req.livenessOnly) args.push("--liveness-temps-only");
      if (req.alsoPortalHealth) args.push("--also-portal-health");
      const label = req.pipelineOnly
        ? "Reset pipeline Pending only"
        : req.historyOnly
          ? "Reset scan history only"
          : req.runsOnly
            ? "Reset scan-run counters only"
            : req.livenessOnly
              ? "Reset liveness temp files (inbox script)"
              : "Reset discovery inbox";
      return {
        script: localScript("reset-scan-inbox.mjs", "maintenance")!,
        args,
        label,
      };
    }
    case "reset-evaluations": {
      if (!status.resetEvaluations) {
        throw new Error("local/reset-evaluations.mjs missing — open Local → Cleanup and install scripts");
      }
      const args = resetArgv(req);
      if (req.reportsOnly) args.push("--reports-only");
      if (req.trackerOnly) args.push("--tracker-only");
      if (req.alsoTrackerAdditions) args.push("--also-tracker-additions");
      if (req.alsoOutput) args.push("--also-output");
      const label = req.reportsOnly
        ? "Reset reports only"
        : req.trackerOnly
          ? "Reset applications tracker only"
          : req.alsoOutput
            ? "Reset evaluations + output PDFs"
            : "Reset evaluations (reports + tracker)";
      return {
        script: localScript("reset-evaluations.mjs", "maintenance")!,
        args,
        label,
      };
    }
    case "reset-all": {
      if (!status.resetAll) {
        throw new Error("local/reset-all.mjs missing — open Local → Cleanup and install scripts");
      }
      const args = resetArgv(req);
      if (req.keepOutput) args.push("--keep-output");
      if (req.keepTrackerAdditions) args.push("--keep-tracker-additions");
      return {
        script: localScript("reset-all.mjs", "maintenance")!,
        args,
        label: req.keepOutput ? "Reset all operational data (keep output/)" : "Reset all operational data",
      };
    }
    case "clean-liveness": {
      if (!status.cleanLiveness) throw new Error("local/clean-liveness-temps.mjs missing");
      const args = resetArgv(req);
      return {
        script: localScript("clean-liveness-temps.mjs", "maintenance")!,
        args,
        label: req.dryRun ? "Preview liveness temp cleanup" : "Clean liveness temp files",
      };
    }
    default:
      throw new Error(`Unknown action: ${(req as RunRequest).action}`);
  }
}
