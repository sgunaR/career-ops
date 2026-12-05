/**
 * Board-level JD access failures from pipeline.md (`access:` labels).
 * Pure — no fs.
 */

/** Reasons shown in Local → India “access blocks” table. */
export const TRACKED_ACCESS_REASONS = Object.freeze([
  "extract_error",
  "bot_challenge",
  "access_blocked",
]);

/**
 * @param {string} reason
 * @returns {string | null}
 */
export function normalizeAccessReason(reason) {
  if (typeof reason !== "string") return null;
  const r = reason.trim().toLowerCase().replace(/\s+/g, "_");
  if (r === "parse_failed" || r === "no_result") return "extract_error";
  return TRACKED_ACCESS_REASONS.includes(r) ? r : null;
}

/**
 * Map a posting URL to an India scanner board id (or hostname for others).
 * @param {string} url
 * @returns {string}
 */
export function boardFromPostingUrl(url) {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "other";
  }
  if (host.includes("naukri.com")) return "naukri";
  if (host.includes("linkedin.com")) return "linkedin";
  if (host.includes("instahyre.com")) return "instahyre";
  if (host.includes("cutshort.io")) return "cutshort";
  if (host.includes("foundit.in") || host.includes("monsterindia")) return "foundit";
  if (host.includes("hirist.com")) return "hirist";
  if (host === "in.indeed.com" || host.endsWith(".indeed.com")) return "indeed-india";
  if (host.includes("peerlist.io")) return "peerlist";
  if (host.includes("wellfound.com") || host.includes("angel.co")) return "wellfound";
  if (host.includes("himalayas.app")) return "himalayas";
  if (host.includes("weworkremotely.com")) return "weworkremotely";
  if (host.includes("jobicy.com")) return "jobicy";
  if (host.includes("ycombinator.com")) return "hn";
  return host.split(".").slice(-2).join(".") || "other";
}

/**
 * @param {{ url: string, accessBlock?: string }[]} inbox
 */
export function computeAccessBlockStats(inbox) {
  /** @type {Map<string, { board: string, extract_error: number, bot_challenge: number, access_blocked: number, total: number }>} */
  const byBoard = new Map();
  const totals = { extract_error: 0, bot_challenge: 0, access_blocked: 0, total: 0 };

  for (const job of inbox) {
    const reason = normalizeAccessReason(job.accessBlock ?? "");
    if (!reason) continue;
    const board = boardFromPostingUrl(job.url);
    let row = byBoard.get(board);
    if (!row) {
      row = { board, extract_error: 0, bot_challenge: 0, access_blocked: 0, total: 0 };
      byBoard.set(board, row);
    }
    row[reason] += 1;
    row.total += 1;
    totals[reason] += 1;
    totals.total += 1;
  }

  const boards = [...byBoard.values()].sort((a, b) => b.total - a.total || a.board.localeCompare(b.board));
  return { boards, totals };
}