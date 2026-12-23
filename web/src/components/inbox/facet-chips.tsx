"use client";

import { Search, X } from "lucide-react";
import type { AtsSource } from "@/lib/explore";
import { ATS_LABEL } from "@/lib/explore";
type InboxChannel = "ats" | "linkedin" | "levels" | "india" | "other";
import { FRESHNESS_WINDOWS, type Seniority } from "@/lib/inbox";
import { CostBadge } from "@/components/cost/cost-badge";
import { cn } from "@/lib/cn";
import { useT } from "@/components/i18n-provider";
import type { T } from "@/lib/i18n";

function translateWindow(t: T, label: string): string {
  switch (label) {
    case "24h":
      return t("24h");
    case "3d":
      return t("3d");
    case "7d":
      return t("7d");
    case "14d":
      return t("14d");
    case "30d":
      return t("30d");
    default:
      return label;
  }
}

function translateSeniority(t: T, s: Seniority): string {
  switch (s) {
    case "lead":
      return t("Lead");
    case "staff":
      return t("Staff");
    case "senior":
      return t("Senior");
    case "mid":
      return t("Mid");
    case "junior":
      return t("Junior");
    case "intern":
      return t("Intern");
  }
}

// Free, client-side facets over the raw firehose — 0 tokens, instant. Mirrors the
// Explore chip language so the two surfaces read as one system. On mobile the chip
// row scrolls INSIDE its own container (never the page).
export function FacetChips({
  within,
  setWithin,
  sources,
  toggleSource,
  seniorities,
  toggleSeniority,
  locQ,
  setLocQ,
  kw,
  setKw,
  channels,
  toggleChannel,
  availChannels,
  eligibility,
  setEligibility,
  showEligibilityFilter,
  availSources,
  availSeniorities,
  resultCount,
  totalCount,
  anyActive,
  onClear,
  showSearchField = true,
}: {
  within: number | null;
  setWithin: (d: number | null) => void;
  sources: Set<AtsSource>;
  toggleSource: (s: AtsSource) => void;
  seniorities: Set<Seniority>;
  toggleSeniority: (s: Seniority) => void;
  locQ: string;
  setLocQ: (v: string) => void;
  kw: string;
  setKw: (v: string) => void;
  channels: Set<InboxChannel>;
  toggleChannel: (c: InboxChannel) => void;
  availChannels: InboxChannel[];
  eligibility: "all" | "ok" | "warn";
  setEligibility: (v: "all" | "ok" | "warn") => void;
  showEligibilityFilter: boolean;
  availSources: AtsSource[];
  availSeniorities: Seniority[];
  resultCount: number;
  totalCount: number;
  anyActive: boolean;
  onClear: () => void;
  /** When false, search lives in the pipeline page header (URL-synced). */
  showSearchField?: boolean;
}) {
  const t = useT();
  function translateChannel(c: InboxChannel): string {
    switch (c) {
      case "ats":
        return t("ATS careers");
      case "linkedin":
        return t("LinkedIn");
      case "levels":
        return t("Levels.fyi");
      case "india":
        return t("India boards");
      case "other":
        return t("Other");
    }
  }

  return (
    <div className="sticky top-0 z-10 -mx-1 space-y-2.5 rounded-xl border border-border bg-background/95 px-1 py-3 backdrop-blur-sm supports-[backdrop-filter]:bg-background/80">
      {/* keyword search + live count */}
      <div className="flex items-center gap-3">
        {showSearchField ? (
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              type="search"
              aria-label={t("Search inbox")}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder={t("Search company, role, location, or URL…")}
              className="w-full rounded-lg border border-border bg-surface/60 py-2 pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-faint focus:border-brand/50 focus-visible:ring-2 focus-visible:ring-brand/40 max-sm:min-h-[44px] [&::-webkit-search-cancel-button]:appearance-none"
            />
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-xs text-muted">
            {t("Use the search box above, or filter with the chips below.")}
          </p>
        )}
        <span className="shrink-0 text-xs text-muted">
          <span className="tabular-nums text-foreground">{resultCount}</span>
          <span className="text-faint">/{totalCount}</span>
        </span>
      </div>

      {/* chip row — desktop wraps, mobile scrolls inside the container */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {/* freshness (single-select segmented; click active to clear) */}
        <div className="inline-flex shrink-0 rounded-lg border border-border bg-surface/40 p-0.5">
          {FRESHNESS_WINDOWS.map((w) => (
            <button
              key={w.days}
              type="button"
              onClick={() => setWithin(within === w.days ? null : w.days)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors max-sm:min-h-[44px]",
                within === w.days ? "bg-brand-soft text-brand-text" : "text-muted hover:text-foreground",
              )}
            >
              {translateWindow(t, w.label)}
            </button>
          ))}
        </div>

        {availChannels.map((c) => (
          <Pill key={c} on={channels.has(c)} onClick={() => toggleChannel(c)}>
            {translateChannel(c)}
          </Pill>
        ))}

        {availSources.map((s) => (
          <Pill key={s} on={sources.has(s)} onClick={() => toggleSource(s)}>
            {ATS_LABEL[s]}
          </Pill>
        ))}

        {showEligibilityFilter && (
          <EligibilitySegment
            value={eligibility}
            onChange={setEligibility}
            labels={{ all: t("All"), ok: t("Eligible"), warn: t("Check geo") }}
          />
        )}

        {availSeniorities.map((s) => (
          <Pill key={s} on={seniorities.has(s)} onClick={() => toggleSeniority(s)}>
            {translateSeniority(t, s)}
          </Pill>
        ))}

        {/* location contains */}
        <input
          value={locQ}
          onChange={(e) => setLocQ(e.target.value)}
          placeholder={t("location…")}
          className="w-28 shrink-0 rounded-full border border-border bg-surface/40 px-3 text-xs outline-none transition-colors placeholder:text-faint focus:border-brand/40 max-sm:min-h-[44px] py-1"
        />

        {anyActive && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 text-xs text-faint transition-colors hover:text-foreground max-sm:min-h-[44px]"
          >
            <X className="size-3" /> {t("Clear")}
          </button>
        )}
      </div>

      {/* Token-honesty is bidirectional: the "free" reassurance is as always-visible
          as the tray's "spend" cue (mobile + desktop) — never desktop-only. */}
      <div className="flex items-center gap-1.5">
        <CostBadge kind="free" size="xs" />
        <span className="text-[11px] text-faint">{t("Filtering is free — only scoring uses tokens.")}</span>
      </div>
    </div>
  );
}

function EligibilitySegment({
  value,
  onChange,
  labels,
}: {
  value: "all" | "ok" | "warn";
  onChange: (v: "all" | "ok" | "warn") => void;
  labels: { all: string; ok: string; warn: string };
}) {
  const options = [
    { id: "all" as const, label: labels.all },
    { id: "ok" as const, label: labels.ok },
    { id: "warn" as const, label: labels.warn },
  ];
  return (
    <div className="inline-flex shrink-0 rounded-lg border border-border bg-surface/40 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors max-sm:min-h-[44px]",
            value === o.id ? "bg-brand-soft text-brand-text" : "text-muted hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors max-sm:min-h-[44px]",
        on ? "border-brand/40 bg-brand-soft text-brand-text" : "border-border text-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
