"use client";

import Link from "next/link";
import { CheckCircle2, Loader2, Radar, RefreshCw, ShieldAlert } from "lucide-react";
import { clearActionReady, clearRunExtra } from "@/lib/local-clear-web";
import type { ClearCommand } from "@/lib/local-data-inventory";
import type { LocalToolsStatus } from "@/lib/local-tools-shared";
import { LocalBoardHealth } from "@/components/local-tools/local-board-health";
import { CopyLine, LocalSection, Pill } from "@/components/local-tools/local-ui";
import { LocalDataPanel } from "@/components/local-tools/local-data-panel";
import { LocalToolLog, LocalToolsLoading, useLocalToolRunner } from "@/components/local-tools/local-tool-runner";

type Tool = { label: string; what: string; ok: (s: LocalToolsStatus) => boolean };

const TOOLS: Tool[] = [
  { label: "India scanner", what: "Naukri, LinkedIn, Peerlist… (step 3)", ok: (s) => s.indiaScan },
  { label: "Portal scan (npm run scan)", what: "Remote boards + tracked_companies in portals.yml (step 2)", ok: (s) => s.scanAll },
  { label: "Career-page wrapper", what: "Optional single-employer scan (step 2)", ok: (s) => s.scanCareer },
  { label: "Company directory", what: "Employer list built from your scans", ok: (s) => s.harvestCompanies },
  {
    label: "Reset tools",
    what: "Clean-slate resets (step 13)",
    ok: (s) => s.resetInbox && s.resetEvaluations && s.resetAll && s.cleanLiveness,
  },
];

const INSTALL: { note: string; cmd: string }[] = [
  { note: "Dependencies", cmd: "npm install" },
  { note: "Browser for PDFs and the India scrapers", cmd: "npx playwright install chromium" },
  {
    note: "Profile + gitignored local/ + data scan files (safe to re-run)",
    cmd: "node doctor.mjs --json --init-templates --init-local",
  },
  { note: "Or local workspace only", cmd: "npm run bootstrap:local" },
  { note: "This web app", cmd: "cd web && npm ci && npm run dev" },
  { note: "LaTeX engine for the CV (first compile downloads packages, ~4 min, once)", cmd: "scoop install tectonic" },
];

export function LocalSetupPanel() {
  const { status, busy, label, logs, result, refresh, start } = useLocalToolRunner();

  if (!status) return <LocalToolsLoading />;

  function runClear(cmd: ClearCommand, mode: "dry-run" | "run") {
    if (!cmd.webRun) return;
    if (mode === "run" && cmd.webRun.confirmText && !window.confirm(cmd.webRun.confirmText)) return;
    void start(cmd.webRun.action, clearRunExtra(cmd.webRun, mode));
  }

  const clearRunner = {
    busy,
    canRun: (cmd: ClearCommand) => (cmd.webRun ? clearActionReady(cmd.webRun.action, status) : false),
    onPreview: (cmd: ClearCommand) => runClear(cmd, "dry-run"),
    onRun: (cmd: ClearCommand) => runClear(cmd, "run"),
  };

  return (
    <div className="space-y-6">
      <LocalSection n="1a" title="Are the tools installed?" hint="Read from your local/ folder">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {TOOLS.map((t) => {
            const ok = t.ok(status);
            return (
              <li key={t.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                {ok ? (
                  <CheckCircle2 className="size-4 shrink-0 text-brand" />
                ) : (
                  <ShieldAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <span className="font-medium text-foreground">{t.label}</span>
                <span className="text-xs text-muted">{t.what}</span>
                <span className="ml-auto">{ok ? <Pill tone="brand">ready</Pill> : <Pill tone="warn">missing</Pill>}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {status.bootstrapLocal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start("bootstrap-local")}
              className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Radar className="size-4" />}
              Set up local/ workspace
            </button>
          )}
          {!status.indiaScan && status.bootstrap && !status.bootstrapLocal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start("bootstrap-india")}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Radar className="size-4" />}
              India scanner only
            </button>
          )}
          {(!status.resetInbox || !status.resetAll) && status.bootstrapLocalReset && !status.bootstrapLocal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void start("bootstrap-local-reset")}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              Install cleanup scripts
            </button>
          )}
          <button type="button" onClick={refresh} className="inline-flex items-center gap-1 text-xs text-faint hover:text-muted">
            <RefreshCw className="size-3" /> re-check
          </button>
        </div>
      </LocalSection>

      <LocalSection n="1b" title="Install from scratch" hint="Once per machine — run in the repo folder">
        <ul className="space-y-2.5">
          {INSTALL.map((i) => (
            <li key={i.cmd}>
              <p className="mb-1 text-xs text-muted">{i.note}</p>
              <CopyLine text={i.cmd} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-faint">
          Your own files (<code>cv.md</code>, <code>config/profile.yml</code>, <code>portals.yml</code>, <code>modes/_*.md</code>) are
          never overwritten by updates.
        </p>
      </LocalSection>

      <LocalSection n="1c" title="Log in to the India boards and check health" hint="Green = ready · amber = log in again">
        <p className="mb-3 text-xs text-muted">
          Naukri, LinkedIn, Instahyre, foundit, Indeed, Peerlist and Wellfound need a one-time login. <strong>Login</strong> opens a
          browser: sign in, then press Enter in the terminal that started this app.
        </p>
        {status.indiaScan ? (
          <LocalBoardHealth lane="india" busy={busy} onLoginBoard={(b) => void start("india-login", { board: b })} />
        ) : (
          <p className="text-xs text-muted">Set up the India scanner first (1a).</p>
        )}
      </LocalSection>

      <LocalDataPanel id="data" runner={clearRunner} />

      <LocalSection id="maintenance" n={13} title="Maintenance" hint="Step 13 — cleanup tab">
        <p className="text-xs text-muted">
          Health checks, every reset script (preview + run), and install/bootstrap live on the dedicated Cleanup tab.
          You can also use Preview / Run on each command in the Data section above.
        </p>
        <Link
          href="/local/cleanup"
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2 text-sm font-medium text-white dark:bg-amber-700"
        >
          Open Cleanup & resets
        </Link>
      </LocalSection>

      <LocalToolLog busy={busy} label={label} result={result} logs={logs} />
    </div>
  );
}
