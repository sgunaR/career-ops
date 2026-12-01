import { BarChart3, Clock3, Layers } from "lucide-react";

type Bucket = { label: string; count: number; pct: number };

type ScrapeMarketMetrics = {
  lane: string;
  coverage: {
    uniqueSeen: number;
    uniqueAdded: number;
    analyzed: number;
    withYearsHint: number;
  };
  portals: Bucket[];
  roleFamilies: Bucket[];
  titles: Bucket[];
  minYears: Bucket[];
  yearRanges: Bucket[];
};

const BAR_TONES = ["bg-brand", "bg-sky-400", "bg-emerald-400", "bg-yellow-300", "bg-orange-300", "bg-violet-400"];

function BarList({
  eyebrow,
  title,
  items,
  empty,
}: {
  eyebrow: string;
  title: string;
  items: Bucket[];
  empty: string;
}) {
  const max = Math.max(1, ...items.map((row) => row.count));
  return (
    <section className="rounded-xl border border-border bg-surface/40 p-5">
      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-text">{eyebrow}</p>
      <h3 className="mt-1 text-sm font-semibold text-foreground">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {items.map((row, index) => (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate text-foreground">{row.label}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {row.count} <span className="text-faint">({row.pct.toFixed(0)}%)</span>
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-background">
                <div
                  className={`h-full rounded-full ${BAR_TONES[index % BAR_TONES.length]}`}
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface/40 px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function ScrapeMarketPanel({ metrics }: { metrics: ScrapeMarketMetrics }) {
  const yoeRate =
    metrics.coverage.analyzed > 0
      ? Math.round((metrics.coverage.withYearsHint / metrics.coverage.analyzed) * 100)
      : 0;

  return (
    <div className="mt-6 space-y-5">
      <p className="text-sm text-muted">
        From <code className="text-xs">data/scan-history.tsv</code> — unique India-board postings with status{" "}
        <strong className="font-medium text-foreground">added</strong> (rows that reached your pipeline). YOE is parsed from
        Naukri URL slugs and title text (2, 2.5, 3–5, …), not from JD bodies.
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Added to pipeline" value={metrics.coverage.uniqueAdded} hint={`${metrics.coverage.analyzed} in this view`} />
        <MetricCard label="Boards seen" value={metrics.portals.length} />
        <MetricCard label="YOE parsed" value={`${yoeRate}%`} hint={`${metrics.coverage.withYearsHint} of ${metrics.coverage.analyzed}`} />
        <MetricCard label="Unique URLs" value={metrics.coverage.uniqueSeen} hint="All India rows, any status" />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <BarList
          eyebrow="Roles"
          title="Role families (title keywords)"
          items={metrics.roleFamilies}
          empty="No India scrape rows yet — run an India board scan from Local → India."
        />
        <BarList
          eyebrow="Boards"
          title="Postings by board"
          items={metrics.portals}
          empty="No portal breakdown yet."
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <BarList
          eyebrow="Experience"
          title="Minimum years mentioned (per posting)"
          items={metrics.minYears}
          empty="No YOE in URLs/titles yet — common on Naukri slugs."
        />
        <BarList
          eyebrow="Experience"
          title="Stated ranges (2–4 yrs, 3–5 yrs, …)"
          items={metrics.yearRanges}
          empty="No year ranges detected."
        />
      </div>

      <BarList
        eyebrow="Titles"
        title="Most common job titles (verbatim)"
        items={metrics.titles}
        empty="No titles to show."
      />
    </div>
  );
}

/** Compact block for Local → India (same metrics object). */
export function ScrapeMarketTeaser({ metrics }: { metrics: ScrapeMarketMetrics }) {
  if (metrics.coverage.analyzed === 0) return null;
  const topFamily = metrics.roleFamilies[0];
  const topYoe = metrics.minYears[0];
  return (
    <section className="rounded-xl border border-border bg-surface/40 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Layers className="size-4 text-brand" />
        <h2 className="text-sm font-semibold text-foreground">Scrape statistics</h2>
        <a href="/analytics?view=market" className="ml-auto text-xs text-brand hover:underline">
          Full breakdown →
        </a>
      </div>
      <p className="mt-2 text-xs text-muted">
        {metrics.coverage.uniqueAdded} India postings added · top family:{" "}
        <strong className="text-foreground">{topFamily?.label ?? "—"}</strong>
        {topYoe ? (
          <>
            {" "}
            · most common min YOE: <strong className="text-foreground">{topYoe.label}</strong> ({topYoe.count})
          </>
        ) : null}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <MiniBars icon={<BarChart3 className="size-3.5" />} title="Role families" items={metrics.roleFamilies.slice(0, 5)} />
        <MiniBars icon={<Clock3 className="size-3.5" />} title="Min years" items={metrics.minYears.slice(0, 5)} />
      </div>
    </section>
  );
}

function MiniBars({ icon, title, items }: { icon: React.ReactNode; title: string; items: Bucket[] }) {
  const max = Math.max(1, ...items.map((row) => row.count));
  return (
    <div className="rounded-lg border border-border/80 bg-background/50 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
        {icon}
        {title}
      </p>
      <ul className="mt-2 space-y-1.5">
        {items.map((row) => (
          <li key={row.label} className="text-[11px]">
            <div className="flex justify-between gap-2 text-muted">
              <span className="truncate">{row.label}</span>
              <span className="tabular-nums text-faint">{row.count}</span>
            </div>
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-surface">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(row.count / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}