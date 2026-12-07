import {
  LayoutDashboard,
  Compass,
  ListChecks,
  Send,
  Radar,
  BarChart3,
  FileText,
  Files,
  Settings,
  CalendarClock,
  MapPinned,
  Building2,
  Coins,
  GitPullRequest,
  GraduationCap,
  Users,
  UserPlus,
  FolderOpen,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";

// Single source of truth for the app's primary destinations — shared by the
// desktop sidebar and the mobile nav so they can never drift.
export type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  chip?: string;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/explore", label: "Explore", icon: Compass, chip: "New" },
  // Pull-safe India/SAP wrappers under gitignored local/ — additive route only.
  { href: "/local", label: "Local", icon: MapPinned },
  { href: "/local/companies", label: "Companies", icon: Building2 },
  { href: "/scheduled-scans", label: "Scheduled scans", icon: CalendarClock },
  { href: "/pipeline", label: "Pipeline", icon: ListChecks },
  { href: "/referrals", label: "Referrals", icon: UserPlus },
  { href: "/network", label: "Network", icon: Users },
  { href: "/followups", label: "Follow-ups", icon: Send },
  { href: "/portals", label: "Portals", icon: Radar },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/telemetry", label: "Telemetry", icon: Coins },
  { href: "/open-source", label: "Open source", icon: GitPullRequest },
  { href: "/gsoc", label: "GSoC", icon: GraduationCap },
  { href: "/cv", label: "CV", icon: FileText },
  { href: "/workspace", label: "New application", icon: FileText, chip: "Easy" },
  { href: "/documents", label: "Documents", icon: Files },
  { href: "/output", label: "Preparation", icon: FolderOpen },
  { href: "/config", label: "Config", icon: Settings },
];

export function visibleNavItems(followupsEnabled: boolean): NavItem[] {
  return followupsEnabled ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.href !== "/followups");
}

/** /local routes that use their own app-nav entry, not the Local guide highlight. */
const LOCAL_STANDALONE = ["/local/companies"] as const;

function isLocalGuidePath(pathname: string) {
  return (
    pathname === "/local" ||
    (pathname.startsWith("/local/") && !LOCAL_STANDALONE.some((p) => pathname === p || pathname.startsWith(`${p}/`)))
  );
}

export function isActivePath(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/local") return isLocalGuidePath(pathname);
  for (const prefix of LOCAL_STANDALONE) {
    if (href === prefix) return pathname === prefix || pathname.startsWith(`${prefix}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
