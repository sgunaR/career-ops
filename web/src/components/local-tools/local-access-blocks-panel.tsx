import { ShieldAlert } from "lucide-react";
import { readPipelineAccessStats } from "@/lib/pipeline-access-server";
import { TRACKED_ACCESS_REASONS } from "@/lib/pipeline-access-stats.mjs";

const REASON_LABEL: Record<string, string> = {
  extract_error: "Extract failed",
  bot_challenge: "Bot / CF",
  access_blocked: "Login / blocked",
};

export function LocalAccessBlocksPanel() {
  const { boards, totals } = readPipelineAccessStats();

  if (totals.total === 0) {
    return (
      <section className="rounded-xl border border-border bg-surface/40 p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-muted" />
          <h2 className="text-sm font-semibold text-foreground">JD access blocks</h2>
        </div>
        <p className="mt-3 text-sm text-muted">
          No tracked access failures in <code className="text-xs">pipeline.md</code> yet. After pipeline waves, rows with{" "}
          <code className="text-xs">access:</code> show which boards block extraction.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-surface/40 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldAlert className="size-4 text-orange-400" />
        <h2 className="text-sm font-semibold text-foreground">JD access blocks</h2>
        <span className="text-xs text-faint">from pipeline · access: extract_error | bot_challenge | access_blocked</span>
      </div>
      <p className="mt-2 text-xs text-muted">
        Totals: {totals.extract_error} extract · {totals.bot_challenge} bot · {totals.access_blocked} blocked — use{" "}
        <strong className="font-medium text-foreground">Login</strong> on amber boards, re-wave <code className="text-xs">extract_error</code>{" "}
        after fixing the browser profile.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border text-[11px] uppercase tracking-wide text-faint">
              <th className="py-2 pr-4 font-medium">Board</th>
              {TRACKED_ACCESS_REASONS.map((r) => (
                <th key={r} className="py-2 px-2 text-right font-medium">
                  {REASON_LABEL[r] ?? r}
                </th>
              ))}
              <th className="py-2 pl-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {boards.map((row) => (
              <tr key={row.board} className="border-b border-border/60 text-foreground">
                <td className="py-2 pr-4 font-medium">{row.board}</td>
                {TRACKED_ACCESS_REASONS.map((r) => (
                  <td key={r} className="py-2 px-2 text-right tabular-nums text-muted">
                    {row[r] || "—"}
                  </td>
                ))}
                <td className="py-2 pl-2 text-right tabular-nums font-medium">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}