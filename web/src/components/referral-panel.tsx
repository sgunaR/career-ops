"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { saveStatus } from "@/lib/pipeline-status.mjs";
import { REFERRAL_ASKED } from "@/lib/referral-stage.mjs";
import { useT } from "@/components/i18n-provider";

type Person = {
  name: string;
  headline: string;
  location: string;
  linkedin: string;
  connected: boolean;
  why: string[];
  note: string;
  message: string;
};
type ManualSearch = { label: string; title: string; query: string; url: string };
type People = { foundAt: string | null; people: Person[]; searches: ManualSearch[]; error?: string | null };

async function post(body: object) {
  const res = await fetch("/api/referrals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

/** People to ask for a referral on this job, and the "I asked" mark. Sends nothing. */
export function ReferralPanel({ n, status, askedOn }: { n: string; status: string; askedOn: string | null }) {
  const t = useT();
  const router = useRouter();
  const [data, setData] = useState<People | null>(null);
  const [busy, setBusy] = useState<"find" | "mark" | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let live = true;
    post({ action: "people", n }).then(
      (json) => { if (live) setData(json); },
      (err: Error) => { if (live) setError(err.message); },
    );
    return () => { live = false; };
  }, [n]);

  async function run(kind: "find" | "mark") {
    setBusy(kind);
    setError("");
    try {
      if (kind === "find") {
        const json = await post({ action: "find", n });
        setData(json);
        if (json.error) setError(json.error);
      } else {
        await saveStatus(n, status, askedOn ? "Evaluated" : REFERRAL_ASKED);
        router.refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setError(t("The browser blocked copying. Select the text and copy it."));
    }
  }

  // From Applied on, the ask is history, so there is nothing to mark there.
  const canMark = status === "Evaluated" || status === REFERRAL_ASKED;
  const button = "inline-flex items-center justify-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted transition-colors hover:border-brand/40 hover:text-brand-text disabled:opacity-60 max-sm:min-h-[44px]";
  return (
    <section aria-labelledby="referral-heading" className="mt-4 rounded-2xl border border-border bg-surface/50 px-5 py-4 print:hidden">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 id="referral-heading" className="mr-auto text-sm font-medium text-foreground">{t("People to ask for a referral")}</h2>
        {askedOn && <Badge tone="good">{t("Asked on {date}", { date: askedOn })}</Badge>}
        {canMark && <button type="button" disabled={busy !== null} className={button} onClick={() => run("mark")}>
          {busy === "mark" && <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />}
          {askedOn ? t("Undo: I haven't asked") : t("I've asked for a referral")}
        </button>}
        <button type="button" disabled={busy !== null} className={button} onClick={() => run("find")}>
          {busy === "find" ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <Users aria-hidden="true" className="size-3.5" />}
          {busy === "find" ? t("Searching LinkedIn…") : data?.foundAt ? t("Search again") : t("Find people")}
        </button>
      </div>
      <p className="mt-1 text-xs text-muted">
        {busy === "find"
          ? t("The scan browser opens for about a minute. Leave it alone until it closes.")
          : t("Open these profiles from your own LinkedIn account. Nothing is sent for you.")}
      </p>
      {error && <p role="alert" className="mt-2 text-xs text-red-500">{error}</p>}
      {data?.foundAt && data.people.length === 0 && (
        <p className="mt-3 text-sm text-muted">{t("No suitable people found on {date}.", { date: data.foundAt })}</p>
      )}
      {data && data.people.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {data.people.map((p) => (
            <li key={p.linkedin} className="py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <a href={p.linkedin} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand-text hover:underline max-sm:min-h-[44px]">
                  {p.name} <ExternalLink aria-hidden="true" className="size-3" />
                </a>
                {p.connected && <Badge tone="good">{t("Connected")}</Badge>}
              </div>
              <p className="text-xs text-muted">{[p.headline, p.location].filter(Boolean).join(" · ")}</p>
              {!p.connected && <p className="mt-0.5 text-xs text-foreground">{p.why.join(" · ")}</p>}
              <div className="mt-2 space-y-2">
                {p.note && <Draft label={t("1. Connection note")} text={p.note} done={copied === `n${p.linkedin}`} onCopy={() => copy(`n${p.linkedin}`, p.note)} />}
                <p className="text-xs text-muted">{t("Attach your CV before you send the message.")}</p>
                <Draft label={p.connected ? t("Message") : t("2. Message after they accept")} text={p.message} done={copied === `m${p.linkedin}`} onCopy={() => copy(`m${p.linkedin}`, p.message)} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && (data.searches.length > 0 ? (
        <details key={`${data.foundAt}-${data.people.length}`} open={Boolean(data.foundAt) && data.people.length === 0} className="mt-3 rounded-md border border-border px-3 py-2 text-xs">
          <summary className="cursor-pointer text-muted hover:text-foreground">{t("Search LinkedIn yourself")}</summary>
          <ol className="mt-2 space-y-2">
            {data.searches.map((s) => (
              <li key={s.url}>
                <p className="text-foreground">{t(s.label, { title: s.title })}</p>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-brand-text hover:underline max-sm:min-h-[44px]">
                  <Search aria-hidden="true" className="size-3 shrink-0" /> {s.query}
                </a>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-muted">{t("Pick engineers who work there now. People with a few hundred connections are more likely to reply than people with a big following.")}</p>
        </details>
      ) : (
        <p className="mt-3 text-sm text-muted">{t("This posting doesn't name the employer, so there is nobody to search for yet. Ask the recruiter which company it is.")}</p>
      ))}
    </section>
  );
}

function Draft({ label, text, done, onCopy }: { label: string; text: string; done: boolean; onCopy: () => void }) {
  const t = useT();
  return (
    <details className="rounded-md border border-border px-3 py-1.5 text-xs">
      <summary className="cursor-pointer text-muted hover:text-foreground">{label}</summary>
      <p className="mt-2 whitespace-pre-wrap text-foreground">{text}</p>
      <button type="button" onClick={onCopy} className="mt-2 font-medium text-brand-text hover:underline">{done ? t("Copied") : t("Copy")}</button>
    </details>
  );
}
