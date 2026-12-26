/**
 * Referral label and referral status of a tracker row, kept in its Notes.
 *
 * `Route: Refer first` is the evaluation's advice and only a label.
 * `Referral asked YYYY-MM-DD` is written when the candidate says they asked.
 * With that note an Evaluated row reads "Referral asked"; on any other status
 * the note is history. The tracker's Status cell stays canonical.
 */

/** A picker choice beside the canonical states, saved as Evaluated plus a note. */
export const REFERRAL_ASKED = "Referral asked";
/** The pipeline tab's `?ref=` value. */
export const REFERRAL_TAB = "asked";
export const REFERRAL_MEANING = "You asked for a referral and have not applied yet.";

export const ROUTE_TONES = /** @type {const} */ ({
  "Refer first": "info",
  "Apply + refer": "good",
  "Apply directly": "muted",
  "Do not apply": "bad",
});
/** @typedef {keyof typeof ROUTE_TONES} ApplyRoute */

const ASKED = /(?:^|;\s*)(Referral asked (\d{4}-\d{2}-\d{2}))(?=\s*(?:;|$))/;
const NOT_ASKED = /(?:^|;\s*)(Referral not asked)(?=\s*(?:;|$))/;
const ROUTE = /(?:^|;\s*)Route: (Refer first|Apply \+ refer|Apply directly|Do not apply)(?=\s*(?:;|$))/;

/** @param {string | undefined} notes @returns {string | null} the day the referral was asked for */
export function referralAskedOn(notes) {
  return ASKED.exec(String(notes ?? ""))?.[2] ?? null;
}

/** @param {string | undefined} notes @returns {ApplyRoute | null} */
export function applyRoute(notes) {
  return /** @type {ApplyRoute | undefined} */ (ROUTE.exec(String(notes ?? ""))?.[1]) ?? null;
}

/** The status to show: the tracker's own, or "Referral asked".
 * @param {{ status: string, notes?: string }} row @returns {string} */
export function shownStatus(row) {
  return row.status === "Evaluated" && referralAskedOn(row.notes) ? REFERRAL_ASKED : row.status;
}

/**
 * What a move writes. Picking Evaluated takes the ask back; every other
 * status leaves the note as history.
 * @param {string | undefined} notes @param {string} to shown status @param {string} day
 * @returns {{ status: string, note: string | null, replaces: string | null }}
 */
export function referralMove(notes, to, day) {
  const asked = ASKED.exec(String(notes ?? ""))?.[1] ?? null;
  if (to === REFERRAL_ASKED) {
    const cleared = NOT_ASKED.exec(String(notes ?? ""))?.[1] ?? null;
    return { status: "Evaluated", note: asked ? null : `Referral asked ${day}`, replaces: asked ? null : cleared };
  }
  if (asked && to === "Evaluated") return { status: to, note: "Referral not asked", replaces: asked };
  return { status: to, note: null, replaces: null };
}

/** The row as it reads after a saved move, until the page reloads it.
 * @template {{ status: string, notes: string }} T
 * @param {T} row @param {string} to @param {string} [day] @returns {T} */
export function withReferralMove(row, to, day = new Date().toLocaleDateString("en-CA")) {
  const { status, note, replaces } = referralMove(row.notes, to, day);
  if (!note) return { ...row, status };
  return { ...row, status, notes: replaces ? row.notes.replace(replaces, note) : [row.notes, note].filter(Boolean).join("; ") };
}

/** set-status.mjs arguments for a move, or null when nothing changes.
 * @param {{ status: string, notes?: string }} row @param {string} to @param {string} day @returns {string[] | null} */
export function referralMoveArgs(row, to, day) {
  const { status, note, replaces } = referralMove(row.notes, to, day);
  if (status === row.status && !note) return null;
  return [
    status === row.status ? "--keep-status" : status,
    ...(note ? ["--note", note] : []),
    ...(replaces ? ["--replace-note", replaces] : []),
  ];
}
