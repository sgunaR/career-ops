"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, CalendarClock, Loader2, Radar } from "lucide-react";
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
      <div className="rounded-xl border border-border bg-surface/40 p-5">
        <div className="flex items-start gap-3">
          <Radar className="mt-0.5 size-5 shrink-0 text-brand" />
          <div className="min-w-0 text-sm">
            <p className="font-medium text-foreground">Global discovery = npm run scan</p>
            <p className="mt-1 text-xs text-muted">
              Each run probes ~100 employers from the Levels 65k list for Greenhouse/Lever/Ashby boards, then scans every resolved board with your title/location filters.
            </p>
            <p className="mt-1 text-xs text-muted">
              Remote aggregators and every employer in <code className="text-[11px]">portals.yml</code>{" "}
              <code className="text-[11px]">tracked_companies</code> are scanned from the CLI — not a separate Local tab.
              This page is for <strong className="font-medium text-foreground">monitoring ATS health</strong>, growing tracked
              boards from the Levels.fyi registry (~65k slugs — discover turns them into scannable ATS URLs over time), and
              occasional single-employer scans. The coverage panel below explains registry vs the ~26 boards health-probes today.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyLine text="npm run scan" />
              <CopyLine text="npm run discover:levels-batch -- --limit 200" />
            </div>
            <p className="mt-2 text-xs text-faint">
              Use the Levels.fyi MCP in Cursor to research employers; batched discover turns slugs into scannable ATS URLs in{" "}
              <code className="text-[11px]">portals.yml</code>.
            </p>
          </div>
        </div>
      </div>

      <LocalBoardHealth lane="ats" busy={busy} />

      <label className="flex items-start gap-2 rounded-lg border border-border bg-surface/40 px-3 py-2.5 text-xs text-muted">
        <input type="checkbox" className="mt-0.5" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
        <span>
          <strong className="text-foreground">Dry-run</strong>: fetch and filter, but write nothing to your pipeline.
        </span>
      </label>

      <LocalSection n="2a" title="Levels.fyi job search (MCP)" hint="Companies with open roles · uses your scan keywords">
        <p className="text-xs text-muted">
          Calls the same <code className="text-[11px]">search-jobs</code> API as the Levels.fyi MCP in Cursor. Keywords come from{" "}
          <code className="text-[11px]">local/india-scan/config.yml</code> (or{" "}
          <code className="text-[11px]">config/levels-fyi-search.yml</code> / <code className="text-[11px]">portals.yml</code>{" "}
          title_filter on the <strong className="font-medium text-foreground">job title</strong> — only tracked roles reach the inbox, same as{" "}
          <code className="text-[11px]">npm run scan</code>). Location defaults to Hyderabad from your profile / india-scan. Matches are written to{" "}
          <code className="text-[11px]">data/pipeline.md</code> and{" "}
          <code className="text-[11px]">data/scan-history.tsv</code> — same as <code className="text-[11px]">npm run scan</code> and{" "}
          <code className="text-[11px]">local/scan-career.mjs</code>.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {runBtn(
            true,
            () => void start("levels-search-jobs", { dryRun: true, maxPages: 1 }),
            "Preview (dry-run)",
            false,
          )}
          {runBtn(
            true,
            () => void start("levels-search-jobs", { maxPages: 2, dryRun }),
            dryRun ? "Search (dry-run)" : "Run job search",
            true,
          )}
        </div>
        <div className="mt-2 space-y-1.5">
          <CopyLine text="npm run levels:search-jobs" />
          <CopyLine text="npm run levels:search-jobs -- --dry-run" />
        </div>
      </LocalSection>

      <LocalSection n="2" title="Run portal scan" hint="Same as npm run scan">
        <p className="text-xs text-muted">
          Hits enabled remote boards and tracked ATS entries — your main non-India discovery path.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {runBtn(true, () => void scan("scan-all"), dryRun ? "Test scan (dry-run)" : "Run npm run scan", true)}
          <Link
            href="/scheduled-scans"
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm text-muted hover:border-brand/40 hover:text-foreground"
          >
            <CalendarClock className="size-4" /> Scheduled scans
          </Link>
        </div>
      </LocalSection>

      <LocalSection n="2b" title="One employer" hint="Optional · pull-safe wrapper">
        <p className="text-xs text-muted">
          When you care about a specific careers site already in <code className="text-[11px]">portals.yml</code> (longer HTTP
          timeout than upstream <code className="text-[11px]">scan.mjs</code>).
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
            false,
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
            <CopyLine text="npm run scan" />
            <CopyLine text="node verify-portals.mjs" />
            <CopyLine text="node local/scan-career.mjs --company SAP" />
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