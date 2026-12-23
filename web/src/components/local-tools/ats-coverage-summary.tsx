"use client";

import { useEffect, useState } from "react";
import { CopyLine } from "@/components/local-tools/local-ui";

export type AtsCoverage = {
  levelsRegistry: number | null;
  discoverBatch: {
    offset: number;
    totalProbed: number;
    totalResolved: number;
    batches: number;
  } | null;
  discovered: {
    fullList: { count: number; enabled: number; path: string } | null;
    hyderabad: { count: number; enabled: number; path: string } | null;
  };
  portalsYaml: {
    trackedCompanies: { total: number; enabled: number };
    jobBoards: { total: number; enabled: number };
    healthProbeCount: number;
    trackedCompaniesExtra: {
      path: string | null;
      configured?: boolean;
      enabled: number;
      total: number;
      missing?: boolean;
    };
  };
  scanEnabledBoards: number;
};

function fmt(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString();
}

export function AtsCoverageSummary({ coverage }: { coverage?: AtsCoverage | null }) {
  const [local, setLocal] = useState<AtsCoverage | null>(coverage ?? null);

  useEffect(() => {
    if (coverage) {
      setLocal(coverage);
      return;
    }
    fetch("/api/local-tools/ats-coverage")
      .then((r) => r.json())
      .then((d: AtsCoverage) => setLocal(d))
      .catch(() => setLocal(null));
  }, [coverage]);

  if (!local?.levelsRegistry) return null;

  const py = local.portalsYaml;
  const disc = local.discovered.fullList?.enabled ?? local.discovered.fullList?.count ?? 0;
  const discHyd = local.discovered.hyderabad?.enabled ?? 0;
  const batch = local.discoverBatch;
  const extra = py.trackedCompaniesExtra;
  const pendingInRegistry = local.levelsRegistry - (batch?.totalProbed ?? 0);

  return (
    <div className="mt-4 rounded-xl border border-border bg-background/50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-faint">Coverage model</p>
      <p className="mt-2 text-xs text-muted">
        The <strong className="font-medium text-foreground">65k</strong> Levels.fyi list is a{" "}
        <em>discover pool</em> (research + batch probe).{" "}
        <strong className="font-medium text-foreground">Check health</strong> only live-probes the{" "}
        <strong className="font-medium text-foreground">{fmt(py.healthProbeCount)}</strong> enabled boards written{" "}
        directly in <code className="text-[11px]">portals.yml</code> — not all 65k at once.
      </p>
      <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-faint">Levels.fyi registry</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">{fmt(local.levelsRegistry)} slugs</dd>
        </div>
        <div>
          <dt className="text-faint">Discover batch progress</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {batch ? (
              <>
                {fmt(batch.totalProbed)} probed · {fmt(batch.totalResolved)} ATS found
                {pendingInRegistry > 0 && (
                  <span className="font-normal text-muted"> · {fmt(pendingInRegistry)} not probed yet</span>
                )}
              </>
            ) : (
              <span className="text-muted">No batch state — run discover:levels-batch</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-faint">Discovered boards (JSON)</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {fmt(disc)} full-list
            {discHyd > 0 && <span className="font-normal text-muted"> · {fmt(discHyd)} Hyderabad subset</span>}
          </dd>
        </div>
        <div>
          <dt className="text-faint">Scanning via npm run scan</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
            {fmt(local.scanEnabledBoards)} enabled
            <span className="font-normal text-muted">
              {" "}
              ({fmt(py.trackedCompanies.enabled)} tracked + {fmt(py.jobBoards.enabled)} boards
              {extra.configured !== false && extra.enabled > 0 ? ` + ${fmt(extra.enabled)} extra` : ""})
            </span>
          </dd>
        </div>
      </dl>
      {extra.configured === false && disc > 0 && (
        <p className="mt-3 text-xs text-amber-800 dark:text-amber-200">
          You have {fmt(disc)} discovered boards on disk but{" "}
          <code className="text-[11px]">tracked_companies_extra</code> is not set in{" "}
          <code className="text-[11px]">portals.yml</code>. Uncomment it (or set{" "}
          <code className="text-[11px]">CAREER_OPS_TRACKED_EXTRA</code>) so scan picks them up.
        </p>
      )}
      {extra.missing && (
        <p className="mt-3 text-xs text-amber-800 dark:text-amber-200">
          <code className="text-[11px]">tracked_companies_extra</code> points at {extra.path} but the file is missing.
        </p>
      )}
      <div className="mt-3 space-y-1.5">
        <CopyLine text="npm run discover:levels-batch -- --limit 200" />
        {extra.configured === false && disc > 0 && (
          <CopyLine text="tracked_companies_extra: seeds/levels-fyi/discovered-tracked-companies.json" />
        )}
      </div>
    </div>
  );
}