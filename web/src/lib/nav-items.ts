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
import { visibleDestinations } from "./nav-destinations.mjs";

const icons = {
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
  FolderOpen,
  MapPinned,
  Building2,
  Coins,
  GitPullRequest,
  GraduationCap,
  Users,
  UserPlus,
};

export type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  chip?: string;
};

export function visibleNavItems(followupsEnabled: boolean): NavItem[] {
  return visibleDestinations(followupsEnabled).map((item) => ({ ...item, icon: icons[item.icon] }));
}

/** /local routes that use their own app-nav entry, not the Local guide highlight. */
const LOCAL_STANDALONE = ["/local/companies"] as const;

function isLocalGuidePath(pathname: string) {
  return (
    pathname === "/local" ||
    (pathname.startsWith("/local/") && !LOCAL_STANDALONE.some((p) => pathname === p || pathname.startsWith(`${p}/`)))
  );
}

export const NAV_ITEMS = visibleNavItems(true);

export function isActivePath(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/local") return isLocalGuidePath(pathname);
  for (const prefix of LOCAL_STANDALONE) {
    if (href === prefix) return pathname === prefix || pathname.startsWith(`${prefix}/`);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}