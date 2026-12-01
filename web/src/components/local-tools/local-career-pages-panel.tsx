"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Loader2 } from "lucide-react";
import { LocalBoardHealth } from "@/components/local-tools/local-board-health";
import { CopyLine, LocalSection } from "@/components/local-tools/local-ui";
import {
  LocalToolLog,
  LocalToolsLoading,
  configuredCliId,
  useLocalToolRunner,
} from "@/components/local-tools/local-tool-runner";

export function LocalCareerPagesPanel() {
  const { status, busy, label, logs, result, start } = useLocalToolRunner();
  const [dryRun, setDryRun] = useState(false);
  const [company, setCompany] = useState("SAP");
  const [several, setSeveral] = useState("EY, Advance Auto Parts");
  const [maxPages, setMaxPages] = useState(1);

  if (!status) return <LocalToolsLoading />;

  const scan = async (action: Parameters<typeof start>[0], extra: Record<string, unknown> = {}) => {
    const out = await start(action, { ...extra, dryRun });
    if (out?.ok && !dryRun && status.harvestCompanies) {
      const cli = configuredCliId();
      await start("harvest-companies", cli ? { cli } : {}, { append: true });
    }
  };

  const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

  const runBtn = (enabled: boolean, onClick: () => void, text: string, primary = true) => (
    <button
      type="button"
      disabled={busy || !enabled}
      onClick={onClick}
      className={
        primary
          ? "inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-50"
          : "inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50"
      }
    >
      {busy && <Loader2 className="size-3.5 animate-spin" />}
      {text}
    </button>
  );

  return (
    <div className="space-y-6">
      <LocalBoardHealth lane="outside" busy={busy} />

      <label className="flex items-start gap-2 rounded-lg border border-border bg-surface/40 px-3 py-2.5 text-xs text-muted">
        <input type="checkbox" className="mt-0.5" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
        <span>
          <strong className="text-foreground">Dry-run</strong>: fetch and filter, but write nothing to your pipeline. Good for a first
          test.
        </span>
      </label>

      <LocalSection n="2C" title="Company career pages" hint="One employer at a time · free">
        <p className="text-xs text-muted">
          For an employer you specifically want (SAP, EY and Advance Auto Parts are set up in many profiles). Not your daily volume path.
          SAP is slow from India, so it uses a longer timeout. Add employers in <code className="text-[11px]">portals.yml</code>, then scan
          here.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[180px] flex-1 text-xs text-muted">
            Company
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="SAP"
              className="mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          <label className="text-xs text-muted">
            Max pages
            <input
              type="number"
              min={1}
              max={20}
              value={maxPages}
              onChange={(e) => setMaxPages(Number(e.target.value) || 1)}
              className="mt-1 block w-20 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          {runBtn(
            status.scanCareer,
            () => void scan("scan-career", { companies: csv(company).slice(0, 1), maxPages }),
            dryRun ? "Test (dry-run)" : "Scan this company",
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[180px] flex-1 text-xs text-muted">
            Several companies (comma-separated)
            <input
              value={several}
              onChange={(e) => setSeveral(e.target.value)}
              placeholder="EY, Advance Auto Parts"
              className="mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>
          {runBtn(
            status.scanCompanies,
            () => void scan("scan-companies", { companies: csv(several) }),
            dryRun ? "Test (dry-run)" : "Scan these",
            false,
          )}
        </div>
        <details className="mt-3 text-xs text-faint">
          <summary className="cursor-pointer select-none hover:text-muted">Command line</summary>
          <div className="mt-1.5 space-y-1.5">
            <CopyLine text="node local/scan-career.mjs --company SAP" />
            <CopyLine text='node local/scan-companies.mjs EY,"Advance Auto Parts"' />
          </div>
        </details>
      </LocalSection>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Building2 className="size-3.5 text-brand" />
          <Link href="/local/companies" className="font-medium text-brand hover:underline">
            Company directory
          </Link>
        </span>
        <span className="text-faint">·</span>
        <Link href="/pipeline" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
          See what landed in Pipeline <ArrowRight className="size-3" />
        </Link>
      </div>

      <LocalToolLog busy={busy} label={label} result={result} logs={logs} />
    </div>
  );
}