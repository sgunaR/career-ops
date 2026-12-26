/**
 * The referral message: the exact job, one line about the candidate, up to
 * three results with a number each, and a portfolio link. Pure, so the server
 * and the browser can both use it.
 */

/** @typedef {{ intro: string, portfolio: string, points: { text: string, tags: string[] }[] }} ReferralPitch */

const words = (/** @type {unknown} */ s) => ` ${String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
const numbers = (/** @type {string} */ s) => s.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** Points whose every number is also in the candidate's own CV text.
 * @param {unknown} points @param {string} cv @returns {{ text: string, tags: string[] }[]} */
export function backedPoints(points, cv) {
  const known = new Set(numbers(cv));
  return (Array.isArray(points) ? points : [])
    .map((p) => ({ text: String(p?.text ?? "").trim(), tags: (Array.isArray(p?.tags) ? p.tags : []).map(String) }))
    .filter((p) => p.text && numbers(p.text).every((n) => known.has(n)));
}

/** The three points closest to the job; the role title counts double and ties keep the profile's order.
 * @param {ReferralPitch["points"]} points @param {string} role @param {string[]} keywords */
export function pickPoints(points, role, keywords) {
  const title = words(role);
  const listed = words(keywords.join(" "));
  const fit = (/** @type {{ tags: string[] }} */ p) =>
    p.tags.reduce((sum, tag) => sum + (title.includes(words(tag)) ? 2 : 0) + (listed.includes(words(tag)) ? 1 : 0), 0);
  return points.map((p) => ({ p, fit: fit(p) })).sort((a, b) => b.fit - a.fit).slice(0, 3).map(({ p }) => p.text);
}

/** @param {{ opening: string, points: string[], pitch: ReferralPitch, url?: string }} parts */
export function referralMessage({ opening, points, pitch, url = "" }) {
  return [
    `${opening} ${pitch.intro ? `I have ${pitch.intro}, and I'd` : "I'd"} be grateful for a referral. My resume is attached.`,
    points.map((p) => `• ${p}`).join("\n\n"),
    [url && `Job: ${url}`, pitch.portfolio && `Portfolio: ${pitch.portfolio}`].filter(Boolean).join("\n"),
  ].filter(Boolean).join("\n\n");
}
