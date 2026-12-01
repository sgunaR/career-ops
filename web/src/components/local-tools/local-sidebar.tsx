"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MapPinned } from "lucide-react";
import { LOCAL_TABS } from "@/lib/local-workflow";
import { cn } from "@/lib/cn";

function isTabActive(pathname: string, tab: { href: string; exact?: boolean }) {
  return tab.exact ? pathname === tab.href : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
}

export function LocalSidebar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Local guide sections">
      <h2 className="mb-2 flex items-center gap-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-faint">
        <MapPinned className="size-3.5" aria-hidden />
        Job-search flow
      </h2>
      <ul className="space-y-0.5">
        {LOCAL_TABS.map((tab) => {
          const active = isTabActive(pathname, tab);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition",
                  active
                    ? "bg-brand font-medium text-brand-foreground"
                    : "text-muted hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {tab.steps && (
                  <span
                    className={cn(
                      "min-w-[2.25rem] text-[11px] font-semibold tabular-nums",
                      active ? "opacity-85" : "text-faint",
                    )}
                  >
                    {tab.steps}
                  </span>
                )}
                <span className={tab.steps ? "" : "pl-0.5"}>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}