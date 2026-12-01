import type { ReactNode } from "react";
import { MapPinned } from "lucide-react";
import { LocalPager } from "@/components/local-tools/local-pager";

export function LocalPageShell({
  title,
  description,
  eyebrow,
  children,
}: {
  title: string;
  description: string;
  /** e.g. "Step 1 of 13" — shown above the title. */
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <article className="w-full max-w-3xl">
      {eyebrow && <p className="mb-1 text-xs font-medium uppercase tracking-wide text-brand">{eyebrow}</p>}
      <div className="flex items-center gap-3">
        <MapPinned className="size-6 text-brand" />
        <h1 className="font-display text-2xl tracking-tight text-landing">{title}</h1>
      </div>
      <p className="mt-1.5 max-w-xl text-sm text-muted">{description}</p>
      <div className="mt-5 border-b border-border pb-5" />
      {children}
      <LocalPager />
    </article>
  );
}