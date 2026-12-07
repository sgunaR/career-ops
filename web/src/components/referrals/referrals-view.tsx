"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Loader2,
  RefreshCw,
  UserPlus,
  CalendarCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageFrame } from "@/components/page-frame";
import { instrumentSerif } from "@/lib/fonts";
import { cn } from "@/lib/cn";

type ReferralRow = {
  status: string;
  name: string;
  title: string;
  company: string;
  linkedin: string;
  trackerNum: string;
  notes: string;
};

type ViewData = {
  ok: boolean;
  date: string;
  funnelCount: number;
  companies: Array<{ company: string; role?: string; fit?: string; trackerNum?: string | number }>;
  todaySection: { date: string; focus: string; rows: ReferralRow[] } | null;
  chromeSession: boolean;
  manualLinks: Array<{ company: string; label: string; url: string }>;
  state: { companyCursor: number; lastRunDate: string | null; seenCount: number };
};

export function ReferralsView() {
  const [data, setData] = useState<ViewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals");
      const json = await res.json();
      if (!res.ok || json.ok === false) throw new Error(json.error || "Failed to load");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const runDiscover = async (opts: { refresh?: boolean; fillFunnel?: boolean } = {}) => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "run",
          refresh: !!opts.refresh,
          fillFunnel: !!opts.fillFunnel,
          topUp: !opts.refresh && !opts.fillFunnel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Run failed");
      await load();
      if (json.discoverNote && (json.idempotent || json.needsLogin)) setError(json.discoverNote);
      else if (json.note && json.idempotent) setError(json.note);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Run failed");
    } finally {
      setRunning(false);
    }
  };

  const mark = async (linkedin: string, status: string) => {
    try {
      const res = await fetch("/api/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark", linkedin, status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Mark failed");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mark failed");
    }
  };

  const rows = data?.todaySection?.rows ?? [];

  return (
    <PageFrame>
      <div className="mx-auto max-w-3xl space-y-8 pb-16">
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            Daily ritual
          </p>
          <h1 className={cn("text-3xl text-balance", instrumentSerif.className)}>
            Referral connects
          </h1>
          <p className="text-sm text-muted max-w-xl">
            Target <strong>{data?.peersPerCompany ?? 3} mid-level engineers</strong> per funnel
            company (no founders/exec). Separate from{" "}
            <a href="/network" className="underline underline-offset-2">
              Network
            </a>{" "}
            (long-term nurture) and from your Connections export.
          </p>
        </header>

        {error && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
            {error}
          </p>
        )}

        <section className="rounded-xl border border-border bg-card p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex items-center gap-2 text-sm">
              <CalendarCheck className="h-4 w-4 text-muted" />
              <span className="font-medium">{data?.date ?? "—"}</span>
              <Badge variant="secondary">{data?.funnelCount ?? 0} in funnel</Badge>
              {!data?.chromeSession && (
                <Badge variant="outline" className="text-amber-700">
                  LinkedIn login needed
                </Badge>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={loading || running}
                onClick={() => load()}
              >
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              </Button>
              <Button
                size="sm"
                disabled={running}
                onClick={() => runDiscover({})}
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Top up today
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={running}
                onClick={() => runDiscover({ fillFunnel: true })}
              >
                Fill funnel (3 each)
              </Button>
            </div>
          </div>

          {data?.companies?.length ? (
            <p className="text-sm text-muted">
              <span className="text-foreground font-medium">Rotation pick: </span>
              {data.companies.map((c) => c.company).join(" · ")}
            </p>
          ) : null}

          {!data?.chromeSession && (
            <p className="text-xs text-muted font-mono">
              node local/india-scan/run.mjs --login linkedin
            </p>
          )}

          {data?.manualLinks?.length ? (
            <ul className="text-sm space-y-1">
              {data.manualLinks.map((l) => (
                <li key={l.url}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                  >
                    {l.company} — {l.label}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Today&apos;s queue</h2>
          {loading && !rows.length ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : !rows.length ? (
            <p className="text-sm text-muted">
              No people yet — use <strong>Top up today</strong> or <strong>Fill funnel (3 each)</strong> once
              LinkedIn Chrome is logged in.
            </p>
          ) : (
            <ul className="space-y-3">
              {rows.map((r) => (
                <li
                  key={r.linkedin}
                  className="rounded-lg border border-border bg-card p-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      <a
                        href={r.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:underline"
                      >
                        {r.name}
                      </a>
                    </p>
                    <p className="text-sm text-muted truncate">
                      {r.title} · {r.company}
                    </p>
                    <Badge variant="outline" className="mt-1 text-xs">
                      {r.status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {r.status === "pending" && (
                      <>
                        <Button size="sm" onClick={() => mark(r.linkedin, "invited")}>
                          Invited
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => mark(r.linkedin, "skip")}
                        >
                          Skip
                        </Button>
                      </>
                    )}
                    {r.status === "invited" && (
                      <Button size="sm" onClick={() => mark(r.linkedin, "connected")}>
                        Connected
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-xs text-faint">
          CLI: <code className="font-mono">node referral-daily.mjs plan</code> ·{" "}
          <code className="font-mono">node referral-daily.mjs run</code> · log file{" "}
          <code className="font-mono">data/referral-connects.md</code>
        </p>
      </div>
    </PageFrame>
  );
}