"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  MessageSquarePlus,
  Users,
  UserPlus,
  Undo2,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageFrame } from "@/components/page-frame";
import { cn } from "@/lib/cn";
import { instrumentSerif } from "@/lib/fonts";
import {
  NETWORK_STAGES,
  NETWORK_TYPES,
  STAGE_LABELS,
  draftReferralMessage,
  REQUEST_STALE_DAYS,
  LINKEDIN_SENT_INVITES_URL,
} from "@/lib/network.mjs";

type Person = {
  n: number;
  added: string;
  name: string;
  company: string;
  type: string;
  linkedin: string;
  why: string;
  stage: string;
  next: string;
  lastTouch: string;
  notes: string;
  daysUntilNext: number | null;
  due: boolean;
  referralReady: boolean;
  daysPending?: number | null;
  stalePending?: boolean;
};

type Nurture = {
  rank: number;
  band: string;
  tip: string;
  domain?: string;
  domains?: string[];
  seniority?: string;
  referralPeer?: boolean;
};

type WarmConnection = {
  name: string;
  company: string;
  title?: string;
  linkedin?: string;
  connectedOn?: string;
  photoUrl?: string;
  matchTier?: string;
  warm?: boolean;
  nurture: Nurture;
};

type SuggestionFace = {
  name: string;
  title?: string;
  linkedin?: string;
  photoUrl?: string;
  domain?: string;
  referralPeer?: boolean;
};

type Suggestion = {
  company: string;
  role?: string;
  status?: string;
  fit?: string;
  warm?: boolean;
  why: string;
  rules: string[];
  domains?: string[];
  primaryDomain?: string;
  faces?: SuggestionFace[];
  searches: Array<{ label: string; url: string }>;
};

type PeopleSuggestion = WarmConnection & {
  tracked?: boolean;
  domain?: string;
  domains?: string[];
  seniority?: string;
  score?: number;
  why?: string;
  source?: string;
  fetchedAt?: string;
};

type Rule = { id: string; title: string; detail: string };

type IntelPayload = {
  ok?: boolean;
  error?: string;
  network?: {
    people?: Person[];
    due?: Person[];
    referralReady?: Person[];
    pending?: Person[];
    stalePending?: Person[];
    today?: string;
  };
  connections?: {
    available: boolean;
    path: string;
    hint?: string;
    total: number;
    matchedTargets?: number;
    warm: WarmConnection[];
    peers: WarmConnection[];
    all: WarmConnection[];
    domainCounts?: Record<string, number>;
    domainLabels?: Record<string, string>;
  };
  suggestions?: {
    rules: Rule[];
    people?: PeopleSuggestion[];
    items: Suggestion[];
    domainLabels?: Record<string, string>;
  };
  pending?: {
    staleDays: number;
    sentInvitesUrl: string;
    open: Person[];
    stale: Person[];
  };
};

type Tab = "board" | "connections" | "suggest" | "pending";
type ViewMode = "board" | "list";

const fieldClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand/50";

const LABELS = STAGE_LABELS as Record<string, string>;
const BOARD_STAGES = NETWORK_STAGES.filter((s: string) => s !== "dormant" && s !== "withdrawn") as string[];

function stageIndex(stage: string): number {
  const i = BOARD_STAGES.indexOf(stage);
  return i >= 0 ? i : 0;
}

function stageColumnTone(stage: string): string {
  switch (stage) {
    case "referral-ready":
      return "border-brand/35 bg-brand-soft/30";
    case "requested":
      return "border-amber-500/25 bg-amber-500/[0.06]";
    case "trusted":
    case "warming":
      return "border-emerald-500/25 bg-emerald-500/[0.06]";
    default:
      return "border-border bg-surface/40";
  }
}

function nextLabel(p: Person): string {
  if (!p.next) return "No next date";
  if (p.due) {
    const d = p.daysUntilNext ?? 0;
    return d < 0 ? `${Math.abs(d)}d overdue` : "Due today";
  }
  if (p.daysUntilNext != null) return `in ${p.daysUntilNext}d`;
  return p.next;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function formatConnectedOn(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** LinkedIn-style avatar: photo when available, initials fallback. */
function ConnectionAvatar({
  name,
  photoUrl,
  size = "md",
}: {
  name: string;
  photoUrl?: string;
  size?: "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const dim = size === "lg" ? "size-14" : size === "sm" ? "size-9" : "size-12";
  const text = size === "lg" ? "text-base" : size === "sm" ? "text-xs" : "text-sm";
  const showImg = Boolean(photoUrl) && !failed;

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full bg-[#0a66c2]/15 text-[#0a66c2] ring-1 ring-border",
        dim,
      )}
      aria-hidden={!showImg}
    >
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote LinkedIn/unavatar URLs; next/image needs a remotePatterns allowlist per host
        <img
          src={photoUrl}
          alt=""
          className="size-full object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className={cn("flex size-full items-center justify-center font-semibold", text)}>
          {initials(name)}
        </span>
      )}
    </div>
  );
}

function ConnectionRow({
  person: c,
  busy,
  onTrack,
}: {
  person: WarmConnection;
  busy?: boolean;
  onTrack?: () => void;
}) {
  const when = formatConnectedOn(c.connectedOn);
  const headline = c.title?.trim() || "LinkedIn member";
  const meta = [c.company?.trim() || null, when ? `Connected ${when}` : null].filter(Boolean).join(" · ");

  const body = (
    <>
      <ConnectionAvatar name={c.name} photoUrl={c.photoUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <h3 className="truncate text-[15px] font-semibold leading-snug text-foreground">{c.name}</h3>
          {c.warm ? <Badge tone="good">Warm</Badge> : null}
          {c.nurture?.domain && c.nurture.domain !== "other" ? (
            <Badge tone={c.nurture.domain === "sap" ? "good" : "info"}>
              {c.nurture.domain === "sap"
                ? "SAP"
                : c.nurture.domain === "fullstack"
                  ? "Full-Stack"
                  : c.nurture.domain === "devops"
                    ? "DevOps"
                    : c.nurture.domain === "security"
                      ? "Cybersecurity"
                      : c.nurture.domain === "ai"
                        ? "AI"
                        : c.nurture.domain}
            </Badge>
          ) : null}
          {c.nurture?.referralPeer ? (
            <Badge tone="warn">{c.nurture.seniority || "peer"}</Badge>
          ) : null}
        </div>
        <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">{headline}</p>
        {meta ? <p className="mt-0.5 truncate text-xs text-faint">{meta}</p> : null}
      </div>
    </>
  );

  return (
    <article className="flex items-start gap-3 border-b border-border/70 px-3 py-3 last:border-0 hover:bg-surface-hover/40">
      {c.linkedin ? (
        <a
          href={c.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-w-0 flex-1 items-start gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {body}
        </a>
      ) : (
        <div className="flex min-w-0 flex-1 items-start gap-3">{body}</div>
      )}
      <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
        {c.linkedin ? (
          <a href={c.linkedin} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="outline">
              <ExternalLink className="size-3.5" /> View
            </Button>
          </a>
        ) : null}
        {onTrack ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onTrack}>
            Track
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function StagePath({ stage }: { stage: string }) {
  const idx = stageIndex(stage);
  return (
    <div className="flex items-center gap-0.5" aria-label={`Stage ${LABELS[stage] || stage}`}>
      {BOARD_STAGES.map((s, i) => (
        <span
          key={s}
          title={LABELS[s] || s}
          className={cn(
            "h-1.5 flex-1 rounded-full",
            i < idx && "bg-brand/45",
            i === idx && "bg-brand",
            i > idx && "bg-border",
          )}
        />
      ))}
    </div>
  );
}

function PersonCard({
  person: p,
  busy,
  onTouch,
  onStage,
  onReady,
  onAsk,
}: {
  person: Person;
  busy: boolean;
  onTouch: () => void;
  onStage: (stage: string) => void;
  onReady: () => void;
  onAsk: () => void;
}) {
  return (
    <article
      className={cn(
        "rounded-lg border border-border bg-surface p-3 shadow-sm",
        p.due && p.stage !== "dormant" && p.stage !== "asked" && "ring-1 ring-amber-500/40",
        p.stage === "referral-ready" && "ring-1 ring-brand/35",
        p.stalePending && "ring-1 ring-red-500/35",
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
          {initials(p.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold">{p.name}</h3>
          <p className="truncate text-xs text-muted">{p.company} · {p.type}</p>
          {p.linkedin ? (
            <a href={p.linkedin} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand hover:underline">
              Profile <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
      </div>
      <div className="mt-3">
        <StagePath stage={p.stage} />
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-faint">{LABELS[p.stage] || p.stage}</span>
          {p.stalePending ? <Badge tone="bad">{p.daysPending}d pending</Badge> : null}
          {p.due && !p.stalePending ? <Badge tone="warn">{nextLabel(p)}</Badge> : null}
        </div>
      </div>
      {p.why ? <p className="mt-2 line-clamp-2 text-xs text-muted">{p.why}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <select
          className="max-w-[9.5rem] rounded-md border border-border bg-surface px-1.5 py-1 text-[11px]"
          value={p.stage}
          disabled={busy}
          onChange={(e) => onStage(e.target.value)}
        >
          {NETWORK_STAGES.map((s: string) => (
            <option key={s} value={s}>{LABELS[s] || s}</option>
          ))}
        </select>
        <Button size="sm" variant="outline" disabled={busy} onClick={onTouch}>
          <MessageSquarePlus className="size-3.5" /> Touch
        </Button>
        {p.stage !== "referral-ready" && p.stage !== "asked" && p.stage !== "dormant" && p.stage !== "withdrawn" && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onReady}>
            <Sparkles className="size-3.5" /> Ready
          </Button>
        )}
        {p.stage === "referral-ready" && (
          <Button size="sm" disabled={busy} onClick={onAsk}>Ask</Button>
        )}
      </div>
    </article>
  );
}

export function NetworkView() {
  const [intel, setIntel] = useState<IntelPayload | null>(null);
  // Start false so SSR + first client paint agree (disabled={true} vs omitted was a
  // hydration mismatch on the Refresh button). The first fetch flips this in useEffect.
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("connections");
  const [view, setView] = useState<ViewMode>("board");
  const [focus, setFocus] = useState<"all" | "due" | "referral">("all");
  const [busy, setBusy] = useState<number | string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [touchFor, setTouchFor] = useState<Person | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(true);
  const [requestDraft, setRequestDraft] = useState<{ name: string; company: string; linkedin: string } | null>(null);
  const [form, setForm] = useState({
    name: "", company: "", type: "peer", linkedin: "", why: "", stage: "prospect", next: "", notes: "",
  });
  const [touchNote, setTouchNote] = useState("");
  const [touchDays, setTouchDays] = useState("14");
  const [connFilter, setConnFilter] = useState<string>("sap");
  const [connQuery, setConnQuery] = useState("");
  const [suggestDomain, setSuggestDomain] = useState<string>("sap");
  const [livePeople, setLivePeople] = useState<PeopleSuggestion[]>([]);
  const [liveMeta, setLiveMeta] = useState<{
    fetchedAt?: string;
    note?: string;
    needsApiKey?: boolean;
    needsLogin?: boolean;
    chromeSession?: boolean;
    provider?: string;
    errors?: Array<{ company?: string; error: string }>;
  } | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [enriching, setEnriching] = useState(false);

  const refetch = useCallback(() => {
    setLoading(true);
    setError(null);
    fetch("/api/network?intel=1")
      .then(async (r) => {
        const json = (await r.json()) as IntelPayload;
        if (!r.ok) throw new Error(json.error || "Failed to load network");
        setIntel(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load"))
      .finally(() => setLoading(false));
  }, []);

  const discoverLive = useCallback((domain: string) => {
    setDiscovering(true);
    setError(null);
    const q = new URLSearchParams({ discover: "1", domain });
    fetch(`/api/network?${q}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok || json.ok === false) throw new Error(json.error || "Live discovery failed");
        setLivePeople(Array.isArray(json.people) ? json.people : []);
        setLiveMeta({
          fetchedAt: json.fetchedAt,
          note: json.note,
          needsApiKey: !!json.needsApiKey,
          needsLogin: !!json.needsLogin,
          chromeSession: !!json.chromeSession,
          provider: json.provider,
          errors: json.errors,
        });
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Live discovery failed"))
      .finally(() => setDiscovering(false));
  }, []);

  async function enrichPaste() {
    if (!pasteText.trim()) return;
    setEnriching(true);
    setError(null);
    try {
      const res = await fetch("/api/network", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "enrich-paste",
          text: pasteText,
          domain: suggestDomain,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.ok === false) throw new Error(json.error || "Enrich failed");
      const incoming = Array.isArray(json.people) ? json.people : [];
      setLivePeople((prev) => {
        const byLi = new Map(prev.map((p) => [String(p.linkedin || "").toLowerCase(), p]));
        for (const p of incoming) byLi.set(String(p.linkedin || "").toLowerCase(), p);
        return [...byLi.values()];
      });
      setLiveMeta({
        fetchedAt: json.fetchedAt,
        note: "Pasted profiles enriched live (photos). Save only the ones you want.",
        provider: "paste",
      });
      setPasteText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enrich failed");
    } finally {
      setEnriching(false);
    }
  }

  useEffect(() => { refetch(); }, [refetch]);

  useEffect(() => {
    if (tab !== "suggest") return;
    discoverLive(suggestDomain);
  }, [tab, suggestDomain, discoverLive]);

  async function post(body: Record<string, unknown>, busyKey: number | string) {
    setBusy(busyKey);
    setError(null);
    try {
      const res = await fetch("/api/network", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Request failed");
      if (json.draft) setDraft(json.draft);
      await refetch();
      return json;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
      return null;
    } finally {
      setBusy(null);
    }
  }

  const people = intel?.network?.people ?? [];
  const dueCount = intel?.network?.due?.length ?? 0;
  const readyCount = intel?.network?.referralReady?.length ?? 0;
  const staleCount = intel?.pending?.stale?.length ?? 0;
  const connections = intel?.connections;
  const suggestions = intel?.suggestions;

  const visible = useMemo(() => {
    if (focus === "due") return people.filter((p) => p.due && p.stage !== "dormant" && p.stage !== "asked" && p.stage !== "withdrawn");
    if (focus === "referral") return people.filter((p) => p.stage === "referral-ready");
    return people.filter((p) => p.stage !== "withdrawn");
  }, [people, focus]);

  const byStage = useMemo(() => {
    const map: Record<string, Person[]> = {};
    for (const s of NETWORK_STAGES) map[s] = [];
    for (const p of visible) (map[p.stage] ?? (map[p.stage] = [])).push(p);
    return map;
  }, [visible]);

  const connectionList = useMemo(() => {
    const all = connections?.all ?? [];
    let rows = all;
    if (connFilter === "warm") rows = all.filter((c) => c.warm);
    else if (connFilter === "peers") {
      rows = all.filter((c) => c.nurture?.referralPeer || c.nurture?.band === "peer");
    } else if (connFilter !== "all") {
      // Domain lane — SAP / Full-Stack / DevOps / Cybersecurity / AI
      rows = all.filter(
        (c) =>
          c.nurture?.domain === connFilter ||
          (Array.isArray(c.nurture?.domains) && c.nurture.domains.includes(connFilter)),
      );
      // Within a domain, lead with Junior–Senior referral peers
      rows = [...rows].sort((a, b) => {
        const peerDelta = Number(b.nurture?.referralPeer) - Number(a.nurture?.referralPeer);
        if (peerDelta) return peerDelta;
        return (b.nurture?.rank ?? 0) - (a.nurture?.rank ?? 0);
      });
    }
    const q = connQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((c) =>
      [c.name, c.title, c.company].some((v) => String(v || "").toLowerCase().includes(q)),
    );
  }, [connections?.all, connFilter, connQuery]);

  const suggestPeople = useMemo(() => {
    // Prefer live web-search hits; fall back to open board prospects only.
    const all = livePeople.length > 0 ? livePeople : (suggestions?.people ?? []);
    if (suggestDomain === "all") return all;
    return all.filter(
      (p) =>
        p.domain === suggestDomain ||
        p.nurture?.domain === suggestDomain ||
        (Array.isArray(p.domains) && p.domains.includes(suggestDomain)) ||
        (Array.isArray(p.nurture?.domains) && p.nurture.domains.includes(suggestDomain)),
    );
  }, [livePeople, suggestions?.people, suggestDomain]);

  const suggestCompanies = useMemo(() => {
    const all = suggestions?.items ?? [];
    if (suggestDomain === "all") return all;
    return all.filter(
      (s) =>
        s.primaryDomain === suggestDomain ||
        (Array.isArray(s.domains) && s.domains.includes(suggestDomain)),
    );
  }, [suggestions?.items, suggestDomain]);

  const tabs: Array<{ id: Tab; label: string; icon: typeof Users; count?: number }> = [
    { id: "connections", label: "My connections", icon: Users, count: connections?.total },
    {
      id: "suggest",
      label: "Suggest",
      icon: UserPlus,
      count: livePeople.length || suggestions?.items?.length || undefined,
    },
    { id: "pending", label: "Pending / withdraw", icon: Undo2, count: staleCount },
    { id: "board", label: "Relationship board", icon: LayoutGrid, count: people.length },
  ];

  return (
    <PageFrame className="max-w-[1400px]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className={`${instrumentSerif.className} text-3xl tracking-tight text-landing`}>Network</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Use people you already know, visit only high-signal new profiles, and withdraw stale invites — never spray-and-pray.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={refetch}
            aria-busy={loading || undefined}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
          </Button>
          <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
            <Plus className="size-3.5" /> Add person
          </Button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-1.5 border-b border-border pb-3">
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
              tab === id ? "bg-brand-soft text-brand-text" : "text-muted hover:bg-surface-hover hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" />
            {label}
            {typeof count === "number" ? (
              <span className="tabular-nums text-faint">{count}</span>
            ) : null}
          </button>
        ))}
      </div>

      {error && (
        <p className="mt-4 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>
      )}

      {draft && (
        <div className="mt-4 rounded-lg border border-brand/30 bg-brand-soft/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium text-brand-text">Referral draft (you send it)</div>
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(draft)}>Copy</Button>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{draft}</p>
          <button type="button" className="mt-2 text-xs text-faint underline" onClick={() => setDraft(null)}>Dismiss</button>
        </div>
      )}

      {showAdd && (
        <form
          className="mt-4 space-y-3 rounded-lg border border-border bg-surface/50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void post({ action: "add", ...form }, "add").then((json) => {
              if (json) {
                setShowAdd(false);
                setForm({ name: "", company: "", type: "peer", linkedin: "", why: "", stage: "prospect", next: "", notes: "" });
              }
            });
          }}
        >
          <div className="text-sm font-medium">Add someone worth knowing</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-muted">Name<input className={fieldClass} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="text-xs text-muted">Company<input className={fieldClass} required value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
            <label className="text-xs text-muted">Type
              <select className={fieldClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {NETWORK_TYPES.map((t: string) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">Stage
              <select className={fieldClass} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
                {NETWORK_STAGES.map((s: string) => <option key={s} value={s}>{LABELS[s] || s}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted sm:col-span-2">LinkedIn URL<input className={fieldClass} value={form.linkedin} onChange={(e) => setForm({ ...form, linkedin: e.target.value })} /></label>
            <label className="text-xs text-muted sm:col-span-2">Why they’re worth it<input className={fieldClass} value={form.why} onChange={(e) => setForm({ ...form, why: e.target.value })} /></label>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy === "add"}>{busy === "add" ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />} Save</Button>
            <Button type="button" variant="ghost" onClick={() => setShowAdd(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {!intel ? (
        <div className="mt-10 flex justify-center py-16 text-muted">
          {error ? (
            <p className="max-w-md text-center text-sm text-red-700 dark:text-red-300">{error}</p>
          ) : (
            <Loader2 className="size-5 animate-spin" />
          )}
        </div>
      ) : tab === "connections" ? (
        <section className="mt-6 space-y-4">
          {!connections?.available ? (
            <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
              <p className="text-sm text-muted">No LinkedIn Connections export found.</p>
              <p className="mt-2 text-xs text-faint max-w-lg mx-auto">{connections?.hint}</p>
              <p className="mt-3 font-mono text-xs text-faint">data/Connections.csv</p>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-border bg-surface/40 px-4 py-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">All</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{connections.total}</div>
                </div>
                <div className="rounded-lg border border-brand/30 bg-brand-soft/30 px-4 py-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">SAP (primary)</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums text-brand-text">
                    {connections.domainCounts?.sap ?? 0}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface/40 px-4 py-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">Referral peers</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{connections.peers.length}</div>
                </div>
                <div className="rounded-lg border border-border bg-surface/40 px-4 py-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">Warm in funnel</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{connections.warm.length}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ["sap", `SAP (${connections.domainCounts?.sap ?? 0})`],
                    ["fullstack", `Full-Stack (${connections.domainCounts?.fullstack ?? 0})`],
                    ["ai", `AI (${connections.domainCounts?.ai ?? 0})`],
                    ["devops", `DevOps (${connections.domainCounts?.devops ?? 0})`],
                    ["security", `Cybersecurity (${connections.domainCounts?.security ?? 0})`],
                    ["peers", `Referral peers (${connections.peers.length})`],
                    ["warm", `Warm (${connections.warm.length})`],
                    ["all", `All (${connections.total})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConnFilter(id)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium",
                      connFilter === id ? "bg-brand-soft text-brand-text" : "text-muted hover:bg-surface-hover",
                      id === "sap" && connFilter !== id && "text-brand-text/80",
                    )}
                  >
                    {label}
                  </button>
                ))}
                <input
                  className={cn(fieldClass, "ml-auto max-w-xs py-1.5")}
                  placeholder="Search name, headline, company…"
                  value={connQuery}
                  onChange={(e) => setConnQuery(e.target.value)}
                />
              </div>

              <p className="text-xs text-faint">
                Grouped by craft domain (SAP first). Titles vary by JD — we match the domain, then prefer Junior → Senior peers who’ll actually connect and can refer later. Click View for the real LinkedIn profile.
              </p>

              <div className="overflow-hidden rounded-xl border border-border bg-surface">
                {connectionList.length === 0 ? (
                  <p className="px-4 py-10 text-center text-sm text-faint">No connections match this filter.</p>
                ) : (
                  connectionList.map((c, i) => (
                    <ConnectionRow
                      key={`${c.linkedin || c.name}-${i}`}
                      person={c}
                      busy={busy === `conn-${i}`}
                      onTrack={
                        c.company
                          ? () =>
                              void post(
                                {
                                  action: "add",
                                  name: c.name,
                                  company: c.company,
                                  type: c.nurture?.band === "recruiter" ? "recruiter" : "peer",
                                  linkedin: c.linkedin,
                                  stage: "connected",
                                  why: `From Connections.csv (${c.nurture?.band || "connection"})`,
                                },
                                `conn-${i}`,
                              )
                          : undefined
                      }
                    />
                  ))
                )}
              </div>
            </>
          )}
        </section>
      ) : tab === "suggest" ? (
        <section className="mt-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Who you can still connect with</h2>
              <p className="mt-1 max-w-2xl text-xs text-muted">
                Live 2nd-degree people via your india-scan LinkedIn Chrome login (same profile as job scraping) — free, no Brave key.
                Already-connected people are excluded. We never send invites — Save prospect only if you want them on the board.
              </p>
              {liveMeta?.fetchedAt ? (
                <p className="mt-1 text-[11px] text-faint">
                  Fetched {new Date(liveMeta.fetchedAt).toLocaleString()}
                  {livePeople.length ? ` · ${livePeople.length} profiles` : ""}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={discovering}
                onClick={() => discoverLive(suggestDomain)}
              >
                {discovering ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                {discovering ? "Finding…" : "Find people live"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowRules((v) => !v)}>
                <BookOpen className="size-3.5" /> {showRules ? "Hide rules" : "Show rules"}
              </Button>
            </div>
          </div>

          {showRules && (
            <ol className="space-y-2 rounded-lg border border-border bg-surface/40 p-4 text-sm">
              {(suggestions?.rules || []).map((r, i) => (
                <li key={r.id} className="flex gap-3">
                  <span className="tabular-nums text-faint">{i + 1}.</span>
                  <div>
                    <div className="font-medium">{r.title}</div>
                    <div className="text-xs text-muted">{r.detail}</div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="flex flex-wrap gap-2">
            {(
              [
                ["sap", "SAP"],
                ["fullstack", "Full-Stack"],
                ["ai", "AI"],
                ["devops", "DevOps"],
                ["security", "Cybersecurity"],
                ["all", "All domains"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSuggestDomain(id)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  suggestDomain === id ? "bg-brand-soft text-brand-text" : "text-muted hover:bg-surface-hover",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {liveMeta?.needsLogin ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
              <p className="font-medium">LinkedIn Chrome login needed (free — same as job scraping)</p>
              <p className="mt-1 text-xs text-muted">
                Run <code className="text-[11px]">node local/india-scan/run.mjs --login linkedin</code>, finish login in the browser window,
                then hit <strong>Find people live</strong>. Uses <code className="text-[11px]">local/india-scan/.browser-data/</code> — no Brave payment.
              </p>
            </div>
          ) : null}
          {liveMeta?.needsApiKey && !liveMeta?.chromeSession ? (
            <div className="rounded-lg border border-border bg-surface/40 px-4 py-3 text-sm">
              <p className="font-medium">Optional fallback: search API key</p>
              <p className="mt-1 text-xs text-muted">
                Prefer the Chrome login above. Or set <code className="text-[11px]">BRAVE_API_KEY</code> / <code className="text-[11px]">SERPAPI_KEY</code>,
                or paste profile URLs below.
              </p>
            </div>
          ) : null}

          <div className="rounded-lg border border-border bg-surface/50 p-3">
            <label className="text-xs font-semibold uppercase tracking-wide text-faint">
              Paste LinkedIn profile URLs (live enrich)
            </label>
            <textarea
              className={cn(fieldClass, "min-h-[72px] font-mono text-xs")}
              placeholder={"https://www.linkedin.com/in/someone\nhttps://www.linkedin.com/in/another"}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" disabled={enriching || !pasteText.trim()} onClick={() => void enrichPaste()}>
                {enriching ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                Enrich live
              </Button>
              <span className="self-center text-[11px] text-faint">
                Already-connected profiles are skipped. Nothing is saved until you click Save prospect.
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">
              Live people ({suggestPeople.length}) — not in your Connections
              {liveMeta?.provider ? ` · via ${liveMeta.provider}` : ""}
            </h3>
            {discovering && suggestPeople.length === 0 ? (
              <p className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-sm text-muted">
                <Loader2 className="size-4 animate-spin" /> Searching public web for LinkedIn profiles…
              </p>
            ) : suggestPeople.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-faint">
                No live profiles yet. Add BRAVE_API_KEY for auto-find, paste /in/ URLs above, or use the company search packs below.
                {liveMeta?.errors?.length ? (
                  <span className="mt-2 block text-[11px] text-amber-700 dark:text-amber-300">
                    Search issues: {liveMeta.errors.map((e) => e.error).slice(0, 2).join("; ")}
                  </span>
                ) : null}
              </p>
            ) : (
              <div className="mt-3 overflow-hidden rounded-xl border border-border bg-surface">
                {suggestPeople.map((p, i) => (
                  <article
                    key={`sug-person-${p.linkedin || p.name}-${i}`}
                    className="flex items-start gap-3 border-b border-border/70 px-3 py-3 last:border-0 hover:bg-surface-hover/40"
                  >
                    <a
                      href={p.linkedin || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn("flex min-w-0 flex-1 items-start gap-3", !p.linkedin && "pointer-events-none")}
                    >
                      <ConnectionAvatar name={p.name} photoUrl={p.photoUrl} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="truncate text-[15px] font-semibold">{p.name}</h4>
                          <Badge tone="warn">Not connected</Badge>
                          {p.source === "live-websearch" ? <Badge tone="info">Live</Badge> : null}
                          {p.domain === "sap" || p.nurture?.domain === "sap" ? <Badge tone="good">SAP</Badge> : null}
                          {(p.domain === "fullstack" || p.nurture?.domain === "fullstack") && <Badge tone="info">Full-Stack</Badge>}
                          {(p.domain === "ai" || p.nurture?.domain === "ai") && <Badge tone="info">AI</Badge>}
                          {(p.domain === "devops" || p.nurture?.domain === "devops") && <Badge tone="info">DevOps</Badge>}
                          {(p.domain === "security" || p.nurture?.domain === "security") && <Badge tone="info">Cyber</Badge>}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-sm text-muted">{p.title || "Open to connect"}</p>
                        <p className="mt-0.5 truncate text-xs text-faint">
                          {[p.company, p.why].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </a>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      {p.linkedin ? (
                        <a href={p.linkedin} target="_blank" rel="noopener noreferrer">
                          <Button size="sm"><ExternalLink className="size-3.5" /> Connect</Button>
                        </a>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === `save-${i}`}
                        onClick={() =>
                          void post(
                            {
                              action: "add",
                              name: p.name,
                              company: p.company,
                              type: "peer",
                              linkedin: p.linkedin,
                              stage: "prospect",
                              why: p.why || `Live suggest · ${p.domain || "peer"}`,
                            },
                            `save-${i}`,
                          )
                        }
                      >
                        Save prospect
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setRequestDraft({
                            name: p.name,
                            company: p.company || "",
                            linkedin: p.linkedin || "",
                          })
                        }
                      >
                        I sent a request…
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">
              New connects at funnel companies ({suggestCompanies.length})
            </h3>
            <p className="mt-1 text-xs text-muted">
              2nd-degree people searches — find Junior→Senior peers you are not connected with yet. We never list your existing Connections here.
            </p>
            {suggestCompanies.length === 0 ? (
              <p className="mt-3 text-sm text-faint">No funnel companies in this domain clear the fit rules yet.</p>
            ) : (
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                {suggestCompanies.map((s) => (
                  <article key={s.company} className={cn("rounded-lg border border-border bg-surface p-4", s.warm && "ring-1 ring-emerald-500/30")}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">{s.company}</h3>
                        <p className="text-xs text-muted">{s.role} · {s.status}{s.fit ? ` · ${s.fit}` : ""}</p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge tone="info">2nd-degree</Badge>
                        {s.warm ? <Badge tone="muted">Have connections</Badge> : null}
                        {(s.domains || []).slice(0, 3).map((d) => (
                          <Badge key={d} tone={d === "sap" ? "good" : "muted"}>
                            {d === "sap" ? "SAP" : d === "fullstack" ? "Full-Stack" : d === "security" ? "Cyber" : d.toUpperCase()}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-muted">{s.why}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {s.searches.map((q) => (
                        <a key={q.url} href={q.url} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline"><ExternalLink className="size-3.5" /> {q.label}</Button>
                        </a>
                      ))}
                    </div>
                    <Button
                      className="mt-3"
                      size="sm"
                      variant="secondary"
                      onClick={() => setRequestDraft({ name: "", company: s.company, linkedin: "" })}
                    >
                      I sent a request…
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : tab === "pending" ? (
        <section className="mt-6 space-y-5">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
            Connection requests unanswered for <strong>{intel?.pending?.staleDays ?? REQUEST_STALE_DAYS}+ days</strong> should be withdrawn so your invite quality stays high.
            {" "}
            <a
              href={intel?.pending?.sentInvitesUrl || LINKEDIN_SENT_INVITES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand hover:underline"
            >
              Open LinkedIn sent invitations ↗
            </a>
            {" "}— withdraw there, then mark withdrawn here.
          </div>

          <div>
            <h2 className="text-sm font-semibold">Stale — withdraw these</h2>
            {(intel?.pending?.stale?.length ?? 0) === 0 ? (
              <p className="mt-3 text-sm text-faint">No stale pending requests. Good.</p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {intel!.pending!.stale.map((p) => (
                  <article key={p.n} className="rounded-lg border border-red-500/25 bg-surface p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">{p.name}</h3>
                        <p className="text-xs text-muted">{p.company}</p>
                        <Badge className="mt-1" tone="bad">{p.daysPending}d waiting</Badge>
                      </div>
                      {p.linkedin ? (
                        <a href={p.linkedin} target="_blank" rel="noopener noreferrer" className="text-xs text-brand hover:underline">Profile</a>
                      ) : null}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <a href={intel?.pending?.sentInvitesUrl || LINKEDIN_SENT_INVITES_URL} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline"><Undo2 className="size-3.5" /> Withdraw on LinkedIn</Button>
                      </a>
                      <Button
                        size="sm"
                        disabled={busy === p.n}
                        onClick={() => void post({ action: "withdraw", n: p.n }, p.n)}
                      >
                        Mark withdrawn here
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="text-sm font-semibold">Still waiting (&lt; {intel?.pending?.staleDays ?? REQUEST_STALE_DAYS}d)</h2>
            <div className="mt-3 grid gap-2">
              {(intel?.pending?.open || []).filter((p) => !p.stalePending).map((p) => (
                <div key={p.n} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                  <div>
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted"> · {p.company}</span>
                    <span className="ml-2 text-xs text-faint">{p.daysPending ?? 0}d</span>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" disabled={busy === p.n} onClick={() => void post({ action: "touch", n: p.n, stage: "connected", note: "Accepted" }, p.n)}>
                      They accepted
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy === p.n} onClick={() => void post({ action: "withdraw", n: p.n }, p.n)}>
                      Withdraw
                    </Button>
                  </div>
                </div>
              ))}
              {(intel?.pending?.open || []).filter((p) => !p.stalePending).length === 0 ? (
                <p className="text-sm text-faint">No fresh pending requests. After you send one from Suggest, use “I sent a request…”.</p>
              ) : null}
            </div>
          </div>
        </section>
      ) : (
        <section className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setFocus("all")} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", focus === "all" ? "bg-brand-soft text-brand-text" : "text-muted")}>All</button>
              <button type="button" onClick={() => setFocus("due")} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", focus === "due" ? "bg-amber-500/15 text-amber-800 dark:text-amber-200" : "text-muted")}>Due ({dueCount})</button>
              <button type="button" onClick={() => setFocus("referral")} className={cn("rounded-md px-2.5 py-1 text-xs font-medium", focus === "referral" ? "bg-brand-soft text-brand-text" : "text-muted")}>Referral ready ({readyCount})</button>
            </div>
            <div className="inline-flex rounded-md border border-border p-0.5">
              <button type="button" onClick={() => setView("board")} className={cn("inline-flex items-center gap-1 rounded px-2 py-1 text-xs", view === "board" ? "bg-brand-soft text-brand-text" : "text-muted")}><LayoutGrid className="size-3.5" /> Board</button>
              <button type="button" onClick={() => setView("list")} className={cn("inline-flex items-center gap-1 rounded px-2 py-1 text-xs", view === "list" ? "bg-brand-soft text-brand-text" : "text-muted")}><List className="size-3.5" /> List</button>
            </div>
          </div>

          {people.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-6 py-16 text-center text-sm text-muted">
              Nobody on the board yet — track a warm connection or a request you sent.
            </div>
          ) : view === "board" ? (
            <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
              <div className="flex min-w-max gap-3">
                {BOARD_STAGES.map((stage) => {
                  const col = byStage[stage] ?? [];
                  return (
                    <section key={stage} className={cn("flex w-[260px] shrink-0 flex-col rounded-xl border", stageColumnTone(stage))}>
                      <header className="flex items-center justify-between border-b border-border/60 px-3 py-2.5">
                        <div>
                          <h2 className="text-xs font-semibold">{LABELS[stage] || stage}</h2>
                          <p className="text-[10px] text-faint">{col.length} people</p>
                        </div>
                      </header>
                      <div className="flex flex-col gap-2.5 p-2.5">
                        {col.length === 0 ? <p className="py-6 text-center text-[11px] text-faint">Empty</p> : col.map((p) => (
                          <PersonCard
                            key={p.n}
                            person={p}
                            busy={busy === p.n}
                            onTouch={() => { setTouchFor(p); setTouchNote(""); }}
                            onStage={(stageNext) => void post({ action: "patch", n: p.n, stage: stageNext }, p.n)}
                            onReady={() => void post({ action: "referral-ready", n: p.n }, p.n)}
                            onAsk={() => {
                              setDraft(draftReferralMessage(p));
                              void post({ action: "ask-referral", n: p.n }, p.n);
                            }}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="border-b border-border bg-surface/60 text-[11px] uppercase tracking-wide text-faint">
                  <tr>
                    <th className="px-3 py-2">Person</th>
                    <th className="px-3 py-2">Progress</th>
                    <th className="px-3 py-2">Next</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => (
                    <tr key={p.n} className="border-b border-border/70">
                      <td className="px-3 py-3">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted">{p.company}</div>
                      </td>
                      <td className="px-3 py-3 w-48"><StagePath stage={p.stage} /><div className="mt-1 text-[11px] text-faint">{LABELS[p.stage]}</div></td>
                      <td className="px-3 py-3 text-xs">{nextLabel(p)}</td>
                      <td className="px-3 py-3">
                        <Button size="sm" variant="outline" onClick={() => { setTouchFor(p); setTouchNote(""); }}>Touch</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {requestDraft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <form
            className="w-full max-w-md space-y-3 rounded-lg border border-border bg-surface p-4 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              void post({
                action: "track-request",
                name: requestDraft.name,
                company: requestDraft.company,
                linkedin: requestDraft.linkedin,
                type: "peer",
              }, "track-request").then((json) => {
                if (json) {
                  setRequestDraft(null);
                  setTab("pending");
                }
              });
            }}
          >
            <div className="text-sm font-medium">Track a connection request</div>
            <p className="text-xs text-muted">After you send the LinkedIn invite, save it here so we can remind you to withdraw if they never accept.</p>
            <label className="block text-xs text-muted">Their name<input className={fieldClass} required value={requestDraft.name} onChange={(e) => setRequestDraft({ ...requestDraft, name: e.target.value })} /></label>
            <label className="block text-xs text-muted">Company<input className={fieldClass} required value={requestDraft.company} onChange={(e) => setRequestDraft({ ...requestDraft, company: e.target.value })} /></label>
            <label className="block text-xs text-muted">Profile URL (optional)<input className={fieldClass} value={requestDraft.linkedin} onChange={(e) => setRequestDraft({ ...requestDraft, linkedin: e.target.value })} /></label>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy === "track-request"}>Save as pending</Button>
              <Button type="button" variant="ghost" onClick={() => setRequestDraft(null)}>Cancel</Button>
            </div>
          </form>
        </div>
      )}

      {touchFor && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <form
            className="w-full max-w-md space-y-3 rounded-lg border border-border bg-surface p-4 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              void post({
                action: "touch",
                n: touchFor.n,
                note: touchNote,
                daysUntilNext: Number.parseInt(touchDays, 10) || 14,
              }, touchFor.n).then((json) => { if (json) setTouchFor(null); });
            }}
          >
            <div className="text-sm font-medium">Log touch · {touchFor.name}</div>
            <label className="block text-xs text-muted">What happened<input className={fieldClass} required value={touchNote} onChange={(e) => setTouchNote(e.target.value)} /></label>
            <label className="block text-xs text-muted">Next follow-up in days<input className={fieldClass} type="number" min={1} max={180} value={touchDays} onChange={(e) => setTouchDays(e.target.value)} /></label>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy === touchFor.n}>{busy === touchFor.n ? <Loader2 className="size-3.5 animate-spin" /> : null} Save</Button>
              <Button type="button" variant="ghost" onClick={() => setTouchFor(null)}>Cancel</Button>
            </div>
          </form>
        </div>
      )}

      <p className="mt-8 text-xs text-faint">
        Local only: <span className="font-mono">data/Connections.csv</span> + <span className="font-mono">data/network.md</span>. career-ops never sends LinkedIn messages or withdraws invites for you.
      </p>
    </PageFrame>
  );
}
