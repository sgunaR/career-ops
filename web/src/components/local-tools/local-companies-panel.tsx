"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Loader2, RefreshCw, Tags } from "lucide-react";
import {
  LocalToolLog,
  LocalToolsLoading,
  type LogLine,
  useLocalToolRunner,
} from "@/components/local-tools/local-tool-runner";
import { useDashboardCli } from "@/lib/use-dashboard-cli";
import {
  KIND_ORDER,
  kindLabel,
  sapCellLabel,
  sapLabel,
} from "@/lib/companies-labels.mjs";

type HarvestSummary = {
  heuristicsUpgraded?: number;
  aiClassified?: number;
  aiUsed?: boolean;
  aiSkippedReason?: string | null;
  remainingUnknown?: number;
};

function parseHarvestSummary(logs: LogLine[]): HarvestSummary | null {
  for (let i = logs.length - 1; i >= 0; i--) {
    const line = logs[i]?.line ?? "";
    const tab = line.indexOf("HARVEST_AI_SUMMARY\t");
    if (tab < 0) continue;
    try {
      return JSON.parse(line.slice(tab + "HARVEST_AI_SUMMARY\t".length)) as HarvestSummary;
    } catch {
      return null;
    }
  }
  return null;
}

type CompanyRow = {
  company_key: string;
  display_name: string;
  company_kind: string;
  sap_role: string;
  confidence: string;
  sources: string;
  first_seen: string;
  last_seen: string;
  sample_titles: string;
  notes: string;
};

type DirectoryPayload = {
  exists: boolean;
  total: number;
  classified: number;
  unclassified: number;
  junkExcluded: number;
  byKind: Record<string, number>;
  bySap: Record<string, number>;
  companies: CompanyRow[];
  envCli?: string | null;
};

const SEGMENT_KIND_ORDER = KIND_ORDER.filter((k) => k !== "unknown");
const SAP_ORDER = ["sap_partner_si", "unknown"];

type SegMode = "kind" | "sap";
type ListScope = "classified" | "unclassified" | "all";

export function LocalCompaniesPanel() {
  const { status, busy, label, logs, result, start } = useLocalToolRunner();
  const { cliId: harvestCliId, envCli, installed, setCliId: setHarvestCli, loading: cliLoading } = useDashboardCli();
  const [data, setData] = useState<DirectoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [seg, setSeg] = useState<SegMode>("kind");
  const [listScope, setListScope] = useState<ListScope>("classified");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [sapFilter, setSapFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [runNote, setRunNote] = useState<string | null>(null);

  const harvestSummary = useMemo(() => parseHarvestSummary(logs), [logs]);

  const load = useCallback(() => {
    setLoading(true);
    fetch("/api/local-tools/companies")
      .then((r) => r.json())
      .then((d: DirectoryPayload) => setData(d))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const rows = data?.companies ?? [];
    const needle = q.trim().toLowerCase();
    const kindOk = new Set(KIND_ORDER);
    return rows.filter((r) => {
      if (r.company_kind === "none" || r.sap_role === "none") return false;
      if (!kindOk.has(r.company_kind)) return false;
      if (listScope === "classified" && r.company_kind === "unknown") return false;
      if (listScope === "unclassified" && r.company_kind !== "unknown") return false;
      if (kindFilter !== "all" && r.company_kind !== kindFilter) return false;
      if (sapFilter !== "all" && r.sap_role !== sapFilter) return false;
      if (!needle) return true;
      return (
        r.display_name.toLowerCase().includes(needle) ||
        r.sample_titles.toLowerCase().includes(needle) ||
        r.sources.toLowerCase().includes(needle)
      );
    });
  }, [data, listScope, kindFilter, sapFilter, q]);

  const groups = useMemo(() => {
    const map = new Map<string, CompanyRow[]>();
    const order =
      seg === "kind"
        ? listScope === "unclassified"
          ? (["unknown"] as string[])
          : SEGMENT_KIND_ORDER
        : SAP_ORDER;
    const allowed = new Set(order);
    const keyOf = (r: CompanyRow) => (seg === "kind" ? r.company_kind : r.sap_role);
    for (const r of filtered) {
      const k = keyOf(r);
      if (!k || k === "none" || !allowed.has(k)) continue;
      if (seg === "kind" && listScope === "classified" && k === "unknown") continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return order.filter((k) => map.has(k)).map((k) => ({ key: k, rows: map.get(k)! }));
  }, [filtered, seg, listScope]);

  const cliForHarvest = harvestCliId;

  useEffect(() => {
    if (busy || result === null) return;
    const s = parseHarvestSummary(logs);
    if (!s) return;
    if (s.aiSkippedReason && !s.aiUsed && (s.aiClassified ?? 0) === 0) {
      setRunNote(`AI did not run: ${s.aiSkippedReason}`);
      return;
    }
    const parts: string[] = [];
    if (s.heuristicsUpgraded) parts.push(`${s.heuristicsUpgraded} upgraded by heuristics`);
    if (s.aiClassified) parts.push(`${s.aiClassified} classified by AI`);
    if (s.remainingUnknown != null) parts.push(`${s.remainingUnknown} still in queue`);
    if (parts.length) {
      setRunNote(`Last run — ${parts.join("; ")}.`);
      if ((s.aiClassified ?? 0) > 0) setListScope("classified");
    }
  }, [busy, result, logs]);

  const runHarvest = useCallback(
    async (aiOnly: boolean) => {
      const cli = harvestCliId;
      if (!cli) {
        setRunNote(
          "No agent CLI is set. Pick one below or on Config — otherwise classification is skipped after harvest (~3s).",
        );
      } else {
        setRunNote(null);
      }
      await start("harvest-companies", {
        aiOnly,
        ...(cli ? { cli } : {}),
      });
      load();
    },
    [harvestCliId, load, start],
  );

  if (!status) return <LocalToolsLoading />;

  const unclassified = data?.unclassified ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1">
          <Tags className="size-3 text-brand" />
          {data?.exists
            ? listScope === "classified"
              ? `${data.classified} classified employers`
              : `${data.classified} classified · ${unclassified} in queue`
            : "no directory yet"}
        </span>
        {data && data.junkExcluded > 0 ? (
          <span className="text-faint">{data.junkExcluded} aggregator placeholders hidden</span>
        ) : null}
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1 text-faint hover:text-muted"
          disabled={loading}
        >
          <RefreshCw className={`size-3 ${loading ? "animate-spin" : ""}`} /> reload
        </button>
      </div>

      <section className="rounded-xl border border-border bg-surface/40 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Building2 className="size-4 text-brand" />
          <h2 className="text-sm font-semibold text-foreground">Company directory</h2>
        </div>
        <p className="mt-1 text-xs text-muted">
          Built from your scan history and kept in <code className="font-mono text-[11px]">data/companies.tsv</code>.
          <strong className="font-medium text-foreground"> Refresh &amp; classify</strong> can take several minutes: it
          processes every employer in the queue via the agent CLI you pick below (not a 3-second heuristic-only pass).
          Results cache in <code className="font-mono text-[11px]">local/company-registry.yml</code>.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted">
            Classify with
            <select
              value={cliForHarvest ?? ""}
              disabled={cliLoading || busy}
              onChange={(e) => {
                const id = e.target.value;
                if (id) setHarvestCli(id);
              }}
              className="mt-1 block min-w-[200px] rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="" disabled>
                {cliLoading ? "Loading…" : "Choose CLI"}
              </option>
              {cliForHarvest && !installed.some((c) => c.id === cliForHarvest) ? (
                <option value={cliForHarvest}>{cliForHarvest} (from Config)</option>
              ) : null}
              {installed.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <a href="/config" className="text-xs text-brand-text hover:underline">
            All settings on Config
          </a>
        </div>
        {!cliForHarvest && !cliLoading ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            Pick an installed CLI — otherwise the queue will not shrink.
          </p>
        ) : null}
        {envCli && envCli !== cliForHarvest ? (
          <p className="mt-1 text-xs text-faint">
            <code className="font-mono text-[11px]">.env</code> has CAREER_OPS_CLI={envCli}; the dashboard uses your
            selection above, not .env.
          </p>
        ) : null}
        {runNote ? (
          <p className="mt-3 rounded-lg border border-border bg-background/80 px-3 py-2 text-xs text-muted">{runNote}</p>
        ) : null}
        {!busy && harvestSummary?.remainingUnknown != null && !runNote ? (
          <p className="mt-2 text-xs text-faint">
            Last harvest: {harvestSummary.aiClassified ?? 0} via AI, {harvestSummary.remainingUnknown} still in queue.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !status.harvestCompanies}
            onClick={() => void runHarvest(false)}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="inline size-4 animate-spin" /> : null}{" "}
            {busy ? "Classifying… (may take a while)" : "Refresh & classify"}
          </button>
          <button
            type="button"
            disabled={busy || !status.harvestCompanies || unclassified === 0}
            onClick={() => void runHarvest(true)}
            className="rounded-full border border-border px-4 py-2 text-sm text-muted hover:border-brand/40 disabled:opacity-50"
            title="Re-run AI only on employers still missing a company type"
          >
            Classify queue only
          </button>
        </div>
        {unclassified > 0 && listScope === "classified" ? (
          <p className="mt-3 text-xs text-faint">
            {unclassified} employers are not shown in this view. Open{" "}
            <button
              type="button"
              className="text-muted underline hover:text-foreground"
              onClick={() => setListScope("unclassified")}
            >
              Needs classification
            </button>{" "}
            or run classify to shrink the queue.
          </p>
        ) : null}

        {data?.exists && (
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setListScope("classified");
                setKindFilter("all");
                setSapFilter("all");
                setSeg("kind");
              }}
              className={
                listScope === "classified"
                  ? "rounded-full bg-brand px-2.5 py-1 text-brand-foreground"
                  : "rounded-full border border-border px-2.5 py-1 text-muted hover:border-brand/40"
              }
            >
              Classified · {data.classified}
            </button>
            {unclassified > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setListScope("unclassified");
                  setKindFilter("all");
                  setSapFilter("all");
                }}
                className={
                  listScope === "unclassified"
                    ? "rounded-full bg-brand px-2.5 py-1 text-brand-foreground"
                    : "rounded-full border border-dashed border-border px-2.5 py-1 text-faint hover:border-brand/40 hover:text-muted"
                }
              >
                Queue · {unclassified}
              </button>
            ) : null}
            {SEGMENT_KIND_ORDER.filter((k) => (data.byKind[k] ?? 0) > 0).map((k) => (
              <button
                key={`k-${k}`}
                type="button"
                onClick={() => {
                  setListScope("classified");
                  setSeg("kind");
                  setKindFilter(k);
                  setSapFilter("all");
                }}
                className={
                  kindFilter === k && seg === "kind" && listScope === "classified"
                    ? "rounded-full bg-brand px-2.5 py-1 text-brand-foreground"
                    : "rounded-full border border-border px-2.5 py-1 text-muted hover:border-brand/40"
                }
              >
                {kindLabel(k)} · {data.byKind[k]}
              </button>
            ))}
            {SAP_ORDER.filter((k) => (data.bySap[k] ?? 0) > 0).map((k) => (
              <button
                key={`s-${k}`}
                type="button"
                onClick={() => {
                  setListScope("all");
                  setSeg("sap");
                  setSapFilter(k);
                  setKindFilter("all");
                }}
                className={
                  sapFilter === k && seg === "sap"
                    ? "rounded-full bg-brand px-2.5 py-1 text-brand-foreground"
                    : "rounded-full border border-border px-2.5 py-1 text-muted hover:border-brand/40"
                }
              >
                {sapLabel(k)} · {data.bySap[k]}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface/40 p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted">
            Show
            <select
              value={listScope}
              onChange={(e) => {
                setListScope(e.target.value as ListScope);
                if (e.target.value === "classified") setKindFilter("all");
              }}
              className="mt-1 block rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="classified">Classified employers</option>
              <option value="unclassified">Needs classification</option>
              <option value="all">All employers</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            Group by
            <select
              value={seg}
              onChange={(e) => setSeg(e.target.value as SegMode)}
              className="mt-1 block rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="kind">Company type</option>
              <option value="sap">SAP partner signal</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            Company type
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              className="mt-1 block rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="all">all</option>
              {KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-muted">
            SAP signal
            <select
              value={sapFilter}
              onChange={(e) => setSapFilter(e.target.value)}
              className="mt-1 block rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="all">all</option>
              {SAP_ORDER.map((k) => (
                <option key={k} value={k}>
                  {sapLabel(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[160px] flex-1 text-xs text-muted">
            Search
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="name, title, source…"
              className="mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setListScope("classified");
              setKindFilter("all");
              setSapFilter("all");
              setQ("");
            }}
            className="rounded-full border border-border px-3 py-2 text-xs text-muted"
          >
            Clear filters
          </button>
        </div>

        {!data?.exists && !loading && (
          <p className="mt-4 text-sm text-muted">
            No <code>data/companies.tsv</code> yet. Click{" "}
            <span className="font-medium text-foreground">Refresh &amp; classify</span> after you have scan results.
          </p>
        )}

        {loading && (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        )}

        {!loading && data?.exists && listScope === "unclassified" && unclassified > 0 && (
          <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted">
            These employers still lack a company type after heuristics. Run{" "}
            <span className="font-medium text-foreground">Refresh &amp; classify</span> or{" "}
            <span className="font-medium text-foreground">Classify unclassified only</span> so the list fits product /
            services / startup buckets for targeting.
          </p>
        )}

        {!loading && data?.exists && (
          <div className="mt-5 space-y-6">
            <p className="text-xs text-faint">
              Showing {filtered.length} of {data.total}
            </p>
            {groups.map(({ key, rows }) => (
              <div key={key}>
                <h3 className="mb-2 text-sm font-semibold text-foreground">
                  {seg === "sap" ? sapLabel(key) : kindLabel(key)}{" "}
                  <span className="font-normal text-faint">({rows.length})</span>
                </h3>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="border-b border-border bg-background/60 text-xs text-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">Company</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                        <th className="px-3 py-2 font-medium">SAP</th>
                        <th className="px-3 py-2 font-medium">Conf</th>
                        <th className="px-3 py-2 font-medium">Sources</th>
                        <th className="px-3 py-2 font-medium">Sample titles</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.company_key} className="border-b border-border/60 last:border-0">
                          <td className="px-3 py-2 text-foreground">{r.display_name}</td>
                          <td className="px-3 py-2 text-muted">{kindLabel(r.company_kind)}</td>
                          <td className="px-3 py-2 text-muted">{sapCellLabel(r.sap_role)}</td>
                          <td className="px-3 py-2 text-faint">{r.confidence}</td>
                          <td className="px-3 py-2 font-mono text-[11px] text-faint">{r.sources}</td>
                          <td className="max-w-[220px] truncate px-3 py-2 text-xs text-muted" title={r.sample_titles}>
                            {r.sample_titles.replace(/\|/g, " · ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {groups.length === 0 && <p className="text-sm text-muted">No companies match these filters.</p>}
          </div>
        )}
      </section>

      <LocalToolLog busy={busy} label={label} result={result} logs={logs} />
    </div>
  );
}