"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LocalSidebar } from "@/components/local-tools/local-sidebar";
import { LocalSubnav } from "@/components/local-tools/local-subnav";

const STANDALONE_PREFIXES = ["/local/companies"] as const;

export function LocalLayoutFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const standalone = STANDALONE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (standalone) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-8 md:px-6">
        {children}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl items-start gap-6 px-4 pb-24 pt-8 md:px-6 lg:gap-10">
      <aside className="sticky top-20 hidden w-56 shrink-0 lg:block" aria-label="Local navigation">
        <LocalSidebar />
      </aside>
      <div className="min-w-0 flex-1">
        <LocalSubnav />
        {children}
      </div>
    </div>
  );
}