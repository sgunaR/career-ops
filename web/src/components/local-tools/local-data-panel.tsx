"use client";

import { Database, ShieldAlert, Trash2 } from "lucide-react";
import {
  CLEAR_COMMANDS,
  DATA_STAGES,
  MANUAL_CLEAR,
  NEVER_AUTO_CLEAR,
  type ClearCommand,
} from "@/lib/local-data-inventory";
import { CopyLine, LocalSection, Pill } from "@/components/local-tools/local-ui";

/** What each stage writes on disk, plus copy-ready clear commands. */
export function LocalDataPanel({
  id = "data",
  hideClearCommands = false,
  runner,
}: {
  id?: string;
  /** Cleanup tab lists commands with Run buttons; hide duplicate list here */
  hideClearCommands?: boolean;
  runner?: {
    busy: boolean;
    canRun: (cmd: ClearCommand) => boolean;
    onPreview: (cmd: ClearCommand) => void;
    onRun: (cmd: ClearCommand) => void;
  };
}) {
  return (
    <LocalSection id={id} title="Data created & how to clear it" hint="Scan → evaluate → CV → apply">
      <p className="text-xs text-muted">
        Every scanner and evaluation step writes files under this repo. Below: what appears when, what the reset
        scripts wipe, and commands for each slice (or everything at once). Prefer{" "}
        <code className="text-foreground">--dry-run</code> before <code className="text-foreground">--yes</code>.
      </p>

      <div className="mt-5 space-y-4">
        {DATA_STAGES.map((stage) => (
          <div key={stage.id} className="rounded-lg border border-border bg-background/50 p-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <Database className="size-3.5 shrink-0 text-brand" />
              <h3 className="text-sm font-semibold text-foreground">{stage.title}</h3>
              <span className="text-xs text-faint">{stage.when}</span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {stage.creates.map((f) => (
                <li key={f.path} className="grid gap-0.5 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-2">
                  <code className="break-all text-foreground">{f.path}</code>
                  <span className="text-muted">{f.note}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-lg border border-border p-3">
        <h3 className="text-sm font-semibold text-foreground">Never auto-cleared (yours)</h3>
        <p className="mt-1 text-xs text-muted">Reset scripts leave these alone on purpose.</p>
        <ul className="mt-2 space-y-1.5">
          {NEVER_AUTO_CLEAR.map((f) => (
            <li key={f.path} className="grid gap-0.5 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-2">
              <code className="break-all text-foreground">{f.path}</code>
              <span className="text-muted">{f.note}</span>
            </li>
          ))}
        </ul>
      </div>

      {!hideClearCommands && (
        <div className="mt-5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-center gap-2">
            <Trash2 className="size-4 text-amber-600 dark:text-amber-400" />
            <h3 className="text-sm font-semibold text-foreground">Clear commands</h3>
          </div>
          <p className="mt-1 text-xs text-muted">
            From the repo root. Backups are created unless you pass <code>--no-backup</code>. For Run buttons, open the{" "}
            <a href="/local/cleanup" className="text-brand hover:underline">
              Cleanup
            </a>{" "}
            tab.
          </p>
          <ul className="mt-3 space-y-3">
            {CLEAR_COMMANDS.map((c) => (
              <li key={c.id}>
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-foreground">{c.label}</span>
                  {c.danger === "hard" ? <Pill tone="warn">destructive</Pill> : <Pill>safe-ish</Pill>}
                </div>
                {c.note && <p className="mb-1 text-[11px] text-faint">{c.note}</p>}
                {runner && c.webRun && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={runner.busy || !runner.canRun(c)}
                      onClick={() => runner.onPreview(c)}
                      className="rounded-full border border-border px-3 py-1 text-[11px] font-medium disabled:opacity-50"
                    >
                      Preview
                    </button>
                    {c.webRun.dryRun !== true && (
                      <button
                        type="button"
                        disabled={runner.busy || !runner.canRun(c)}
                        onClick={() => runner.onRun(c)}
                        className="rounded-full bg-amber-600 px-3 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                      >
                        Run
                      </button>
                    )}
                  </div>
                )}
                <CopyLine text={c.command} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 rounded-lg border border-border p-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-muted" />
          <h3 className="text-sm font-semibold text-foreground">Manual clears (scripts leave these)</h3>
        </div>
        <ul className="mt-3 space-y-3">
          {MANUAL_CLEAR.map((c) => (
            <li key={c.command}>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-foreground">{c.label}</span>
                {c.danger === "hard" ? <Pill tone="warn">careful</Pill> : null}
              </div>
              {c.note && <p className="mb-1 text-[11px] text-faint">{c.note}</p>}
              <CopyLine text={c.command} />
            </li>
          ))}
        </ul>
      </div>
    </LocalSection>
  );
}
