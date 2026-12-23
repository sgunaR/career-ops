"use client";

import Link from "next/link";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { clearActionReady, clearRunExtra } from "@/lib/local-clear-web";
import { CLEAR_COMMANDS, type ClearCommand } from "@/lib/local-data-inventory";
import { LocalDataPanel } from "@/components/local-tools/local-data-panel";
import { CopyLine, LocalSection, Pill } from "@/components/local-tools/local-ui";
import { LocalToolLog, LocalToolsLoading, useLocalToolRunner } from "@/components/local-tools/local-tool-runner";

function ClearCommandRow({
  cmd,
  busy,
  canRun,
  onPreview,
  onRun,
}: {
  cmd: ClearCommand;
  busy: boolean;
  canRun: boolean;
  onPreview: () => void;
  onRun: () => void;
}) {
  const previewOnly = cmd.webRun?.dryRun === true;
  return (
    <li className="rounded-lg border border-border bg-background/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-foreground">{cmd.label}</span>
        {cmd.danger === "hard" ? <Pill tone="warn">destructive</Pill> : <Pill>safe-ish</Pill>}
      </div>
      {cmd.note && <p className="mt-1 text-[11px] text-faint">{cmd.note}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {cmd.webRun && (
          <>
            <button
              type="button"
              disabled={busy || !canRun}
              onClick={onPreview}
              className="rounded-full border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              Preview (dry-run)
            </button>
            {!previewOnly && (
              <button
                type="button"
                disabled={busy || !canRun}
                onClick={onRun}
                className="rounded-full bg-amber-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-amber-700"
              >
                Run
              </button>
            )}
          </>
        )}
        {!cmd.webRun && <span className="text-[11px] text-faint">Terminal only — copy command below</span>}
      </div>
      <div className="mt-2">
        <CopyLine text={cmd.command} />
      </div>
    </li>
  );
}

export function LocalCleanupPanel() {
  const { status, busy, label, logs, result, refresh, start } = useLocalToolRunner();

  if (!status) return <LocalToolsLoading />;

  const scriptsMissing = !status.resetInbox || !status.resetAll;

  function runClear(cmd: ClearCommand, mode: "dry-run" | "run") {
    if (!cmd.webRun) return;
    if (mode === "run" && cmd.webRun.confirmText && !window.confirm(cmd.webRun.confirmText)) return;
    void start(cmd.webRun.action, clearRunExtra(cmd.webRun, mode));
  }

  return (
    <div className="space-y-6">
      {scriptsMissing && status.bootstrapLocalReset && (
        <LocalSection n={0} title="Install cleanup scripts" hint="One click — copies into gitignored local/">
          <p className="text-xs text-muted">
            Reset scripts live under <code>local/</code> after bootstrap. Safe to re-run after every pull.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void start("bootstrap-local-reset")}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Install cleanup scripts
          </button>
        </LocalSection>
      )}

      <LocalSection n={13} title="Run a reset" hint="Preview first, then Run — output streams below">
        <div className="flex items-center gap-2 text-xs text-muted">
          <Trash2 className="size-3.5" />
          Destructive steps back up first. CV, profile, portals and board logins are never touched.
        </div>
        {!status.resetInbox && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            Install scripts above, or run from{" "}
            <Link href="/local/setup" className="underline">
              Setup
            </Link>
            .
          </p>
        )}
        <ul className="mt-4 space-y-3">
          {CLEAR_COMMANDS.map((cmd) => (
            <ClearCommandRow
              key={cmd.id}
              cmd={cmd}
              busy={busy}
              canRun={cmd.webRun ? clearActionReady(cmd.webRun.action, status) : false}
              onPreview={() => runClear(cmd, "dry-run")}
              onRun={() => runClear(cmd, "run")}
            />
          ))}
        </ul>
      </LocalSection>

      <LocalSection title="Health checks" hint="Read-only — terminal">
        <div className="space-y-1.5">
          <CopyLine text="node verify-portals.mjs" />
          <CopyLine text="node local/india-scan/health.mjs" />
          <CopyLine text="node verify-pipeline.mjs" />
          <CopyLine text="node update-system.mjs check" />
        </div>
      </LocalSection>

      <LocalDataPanel id="data" hideClearCommands />

      <LocalToolLog busy={busy} label={label} result={result} logs={logs} />

      <button type="button" onClick={refresh} className="inline-flex items-center gap-1 text-xs text-faint hover:text-muted">
        <RefreshCw className="size-3" /> Re-check installed scripts
      </button>
    </div>
  );
}