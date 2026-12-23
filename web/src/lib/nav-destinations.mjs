// Keep the sidebar, navigation actions and system prompt on the same list.
// Resolve icons only in the UI so the prompt and dispatcher do not need React.
const destinations = /** @type {const} */ ([
  { href: "/", label: "Today", icon: "LayoutDashboard" },
  { href: "/explore", label: "Explore", icon: "Compass", chip: "New" },
  // Pull-safe India/SAP wrappers under gitignored local/ — additive routes only.
  { href: "/local", label: "Local", icon: "MapPinned" },
  { href: "/local/companies", label: "Companies", icon: "Building2" },
  { href: "/scheduled-scans", label: "Scheduled scans", icon: "CalendarClock" },
  { href: "/pipeline", label: "Pipeline", icon: "ListChecks" },
  { href: "/referrals", label: "Referrals", icon: "UserPlus" },
  { href: "/network", label: "Network", icon: "Users" },
  { href: "/followups", label: "Follow-ups", icon: "Send" },
  { href: "/portals", label: "Portals", icon: "Radar" },
  { href: "/analytics", label: "Analytics", icon: "BarChart3" },
  { href: "/telemetry", label: "Telemetry", icon: "Coins" },
  { href: "/open-source", label: "Open source", icon: "GitPullRequest" },
  { href: "/gsoc", label: "GSoC", icon: "GraduationCap" },
  { href: "/cv", label: "CV", icon: "FileText" },
  { href: "/workspace", label: "New application", icon: "FileText", chip: "Easy" },
  { href: "/documents", label: "Documents", icon: "Files" },
  { href: "/output", label: "Preparation", icon: "FolderOpen" },
  { href: "/config", label: "Config", icon: "Settings" },
]);

export function visibleDestinations(followupsEnabled = true) {
  return followupsEnabled ? destinations : destinations.filter((item) => item.href !== "/followups");
}

/** @param {string} path */
function pathname(path) {
  return path.split(/[?#]/)[0];
}

/**
 * A reply may outlive a settings change in this tab or another one. Only
 * Follow-ups needs a fresh read, and a failed read must not allow the move.
 * @param {unknown} path
 * @param {typeof fetch} [fetchFn]
 */
export async function canOpenFollowups(path, fetchFn = fetch) {
  if (typeof path !== "string" || pathname(path) !== "/followups") return false;
  try {
    const response = await fetchFn("/api/followups/cadence?only=enabled", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return response.ok && (await response.json())?.enabled === true;
  } catch {
    return false;
  }
}

/** @param {string} value */
export function isAllowedPath(value, followupsEnabled = false) {
  const path = pathname(value);
  if (visibleDestinations(followupsEnabled).some(({ href }) => href === path)) return true;
  // Only actual detail routes may add segments to a sidebar destination.
  return path === "/apply" || path === "/pipeline/compare"
    || path === "/local" || path.startsWith("/local/")
    || path === "/referrals" || path === "/network"
    || path === "/telemetry" || path === "/open-source" || path === "/gsoc"
    || /^\/pipeline\/\d+(?:\/(?:apply|cv-studio))?$/.test(path)
    || /^\/jobs(?:\/[^/\\]+)?$/.test(path);
}
