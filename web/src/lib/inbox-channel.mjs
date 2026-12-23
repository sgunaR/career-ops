/**
 * Coarse inbox channel from posting URL (client-side, zero tokens).
 * Complements ATS host detection in inbox.ts (greenhouse, lever, …).
 */

/** @typedef {'ats' | 'linkedin' | 'levels' | 'india' | 'other'} InboxChannel */

export const INBOX_CHANNEL_ORDER = /** @type {const} */ (["ats", "linkedin", "levels", "india", "other"]);

/** @type {Record<InboxChannel, string>} */
export const INBOX_CHANNEL_LABEL = {
  ats: "ATS careers",
  linkedin: "LinkedIn",
  levels: "Levels.fyi",
  india: "India boards",
  other: "Other",
};

/**
 * @param {string} url
 * @param {boolean} hasKnownAts — sourceFromUrl matched greenhouse/lever/ashby/workday
 * @returns {InboxChannel}
 */
export function inboxChannelFromUrl(url, hasKnownAts = false) {
  if (hasKnownAts) return "ats";
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  const domainIs = (base) => host === base || host.endsWith(`.${base}`);
  if (domainIs("linkedin.com")) return "linkedin";
  if (domainIs("levels.fyi")) return "levels";
  if (
    domainIs("naukri.com") ||
    domainIs("hirist.com") ||
    domainIs("cutshort.io") ||
    domainIs("instahyre.com") ||
    domainIs("indeed.co.in") ||
    domainIs("indeed.com") ||
    domainIs("wellfound.com") ||
    domainIs("foundit.in") ||
    domainIs("peerlist.io")
  ) {
    return "india";
  }
  if (
    domainIs("greenhouse.io") ||
    domainIs("lever.co") ||
    domainIs("ashbyhq.com") ||
    domainIs("myworkdayjobs.com") ||
    domainIs("workday.com") ||
    domainIs("smartrecruiters.com") ||
    domainIs("jobvite.com") ||
    domainIs("bamboohr.com")
  ) {
    return "ats";
  }
  return "other";
}