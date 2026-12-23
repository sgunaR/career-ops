/** Client-safe helpers: which clear commands the web API can run. */

import type { LocalToolAction, LocalToolsStatus } from "@/lib/local-tools-shared";

export type ClearWebRun = {
  action: Extract<
    LocalToolAction,
    "reset-inbox" | "reset-evaluations" | "reset-all" | "clean-liveness"
  >;
  dryRun?: boolean;
  pipelineOnly?: boolean;
  historyOnly?: boolean;
  runsOnly?: boolean;
  livenessOnly?: boolean;
  alsoPortalHealth?: boolean;
  reportsOnly?: boolean;
  trackerOnly?: boolean;
  alsoTrackerAdditions?: boolean;
  alsoOutput?: boolean;
  keepOutput?: boolean;
  keepTrackerAdditions?: boolean;
  /** Shown before a non–dry-run execute */
  confirmText?: string;
};

export function clearActionReady(action: ClearWebRun["action"], status: LocalToolsStatus): boolean {
  switch (action) {
    case "reset-inbox":
      return status.resetInbox;
    case "reset-evaluations":
      return status.resetEvaluations;
    case "reset-all":
      return status.resetAll;
    case "clean-liveness":
      return status.cleanLiveness;
    default:
      return false;
  }
}

/** Body fields for POST /api/local-tools/run (minus action). */
export function clearRunExtra(
  web: ClearWebRun,
  mode: "dry-run" | "run",
): Record<string, unknown> {
  const {
    action: _a,
    confirmText: _c,
    dryRun: _d,
    ...flags
  } = web;
  if (mode === "dry-run") {
    return { dryRun: true, ...flags };
  }
  return { confirm: true, ...flags };
}