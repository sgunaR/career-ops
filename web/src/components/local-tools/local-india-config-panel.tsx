"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Loader2, RefreshCw, Settings2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { CopyLine } from "@/components/local-tools/local-ui";

type Summary =
  | { ok: false; path?: string; error: string }
  | {
      ok: true;
      path: string;
      boards: string[];
      keywordCount: number;
      maxPages: number | null;
      maxNewOffers: number | null;
      maxNewOffersRaw: unknown;
      peerlistIndiaOnly: boolean;
      implementedBoardCount: number;
      scrapeModes: { cutshort: string; hirist: string; peerlist: string };
      categoryFeeds: {
        hiristCategories: number;
        peerlistRoles: number;
        cutshortLazyScrollRounds: number | null;
      };
      hiristPostingDays: number | null;
      maxPagesHint: string;
      locations: Record<string, unknown>;
      headless: boolean;
    };

export function LocalIndiaConfigPanel() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetch("/api/local-tools/india-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: Summary) => setSummary(d))
      .catch(() => setSummary({ ok: false, error: "Could not read config" }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (open && !summary && !loading) load();
  }, [open, summary, loading, load]);

  const capLabel =
    summary && summary.ok
      ? summary.maxNewOffers == null
        ? "No cap (all qualified matches)"
        : `${summary.maxNewOffers} per run`
      : "—";

  return (
    <section className="rounded-xl border border-border bg-surface/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-5 py-4 text-left"
      >
        <Settings2 className="size-4 shrink-0 text-brand" />
        <span className="text-sm font-semibold text-foreground">Board configuration</span>
        <span className="text-xs text-faint">local/india-scan/config.yml · Hyderabad</span>
        <ChevronDown className={cn("ml-auto size-4 text-muted transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t border-border px-5 pb-5 pt-3 text-xs text-muted">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-[11px] disabled:opacity-50"
            >
              {loading ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
              Refresh
            </button>
            <span>
              Pipeline cap: <strong className="text-foreground">{capLabel}</strong>
            </span>
          </div>
          {!summary || loading ? (
            <p className="text-faint">Loading…</p>
          ) : !summary.ok ? (
            <p className="text-amber-700 dark:text-amber-300">{summary.error}</p>
          ) : (
            <div className="space-y-3">
              <p>
                <strong className="text-foreground">{summary.boards.length}</strong> boards enabled (
                {summary.implementedBoardCount} implemented, Wellfound removed) ·{" "}
                <strong className="text-foreground">{summary.keywordCount}</strong> keyword searches · default max pages{" "}
                <strong className="text-foreground">{summary.maxPages ?? "—"}</strong>
              </p>
              <div className="rounded-lg border border-border/80 bg-background/50 p-3">
                <p className="mb-2 font-medium text-foreground">Category / role feeds</p>
                <ul className="space-y-1 text-[11px] leading-relaxed">
                  <li>
                    <span className="text-muted">cutshort</span>{" "}
                    <code className="text-foreground">{summary.scrapeModes.cutshort}</code>
                    {summary.scrapeModes.cutshort === "profile-tags" && summary.categoryFeeds.cutshortLazyScrollRounds ? (
                      <> · lazy-scroll {summary.categoryFeeds.cutshortLazyScrollRounds} rounds/category</>
                    ) : null}
                  </li>
                  <li>
                    <span className="text-muted">hirist</span>{" "}
                    <code className="text-foreground">{summary.scrapeModes.hirist}</code>
                    {summary.scrapeModes.hirist === "categories" ? (
                      <> · {summary.categoryFeeds.hiristCategories} categories</>
                    ) : null}
                    {summary.hiristPostingDays ? <> · posting≤{summary.hiristPostingDays}d</> : null}
                  </li>
                  <li>
                    <span className="text-muted">peerlist</span>{" "}
                    <code className="text-foreground">{summary.scrapeModes.peerlist}</code>
                    {summary.scrapeModes.peerlist === "categories" ? (
                      <> · {summary.categoryFeeds.peerlistRoles} role pages</>
                    ) : null}
                  </li>
                </ul>
                <p className="mt-2 text-[11px] text-faint">{summary.maxPagesHint}</p>
              </div>
              <div>
                <p className="mb-1 font-medium text-foreground">Search geography (per board)</p>
                <ul className="space-y-1 font-mono text-[11px] text-foreground/90">
                  {Object.entries(summary.locations).map(([k, v]) => (
                    <li key={k}>
                      <span className="text-muted">{k}:</span> {Array.isArray(v) ? v.join(", ") : String(v)}
                    </li>
                  ))}
                </ul>
              </div>
              <p>
                Peerlist India filter: <strong className="text-foreground">{summary.peerlistIndiaOnly ? "on" : "off"}</strong> ·
                Title/location age: still from <code className="text-foreground">portals.yml</code>
              </p>
            </div>
          )}
          <div className="mt-4">
            <p className="mb-1 text-faint">Edit in your repo (bootstrap does not overwrite an existing file):</p>
            <CopyLine text="local/india-scan/config.yml" prefix="›" />
          </div>
        </div>
      )}
    </section>
  );
}