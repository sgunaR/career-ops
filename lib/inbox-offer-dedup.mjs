/**
 * Inbox writers (Levels ingest, india-scan, scan-career) share the same dedup
 * as scan.mjs: URL keys from pipeline + scan-history + tracker, plus
 * company+role keys so Naukri vs LinkedIn vs ATS careers do not duplicate.
 */
import { normalizeCompanyName } from '../invite-match.mjs';

/**
 * @param {object} scan — scan.mjs module
 * @param {object} portalsConfig — parsed portals.yml
 * @param {{ scanHistoryPath?: string, pipelinePath?: string, applicationsPath?: string }} [paths]
 */
export function loadInboxDedupState(scan, portalsConfig, paths = {}) {
  const includeLocation = scan.resolveDedupIncludeLocation(portalsConfig);
  const policy = scan.scanHistoryPolicy(portalsConfig);
  const snap = scan.loadDedupSnapshot(policy, normalizeCompanyName, { includeLocation, ...paths });
  return {
    ...snap,
    policy,
    includeLocation,
    canonicalize: normalizeCompanyName,
    /** Company+role keys admitted this batch (seeded from snapshot). */
    runRoles: new Set(snap.seenCompanyRoles),
    runUrlKeys: new Set(),
  };
}

/**
 * @param {{ company?: string, title?: string, role?: string, location?: string, url: string, requisitionId?: string }} offer
 * @param {ReturnType<typeof loadInboxDedupState>} state
 * @param {object} scan
 * @returns {{ key: string | null, baseKey: string | null }}
 */
export function inboxOfferRoleKeys(offer, state, scan) {
  const company = String(offer.company ?? '').trim();
  const title = String(offer.title ?? offer.role ?? '').trim();
  if (!company) return { key: null, baseKey: null };
  const baseKey = scan.companyRoleDedupKey(company, title, state.canonicalize);
  const key = state.includeLocation
    ? scan.companyRoleDedupKey(company, title, state.canonicalize, offer.location || '')
    : baseKey;
  return { key, baseKey };
}

/**
 * @returns {'url' | 'role' | null}
 */
export function inboxOfferDuplicateReason(offer, state, scan) {
  const url = offer.url || '';
  const urlKey = scan.seenJobKey(url);
  if (urlKey && (state.seen.has(urlKey) || state.runUrlKeys.has(urlKey))) {
    return 'url';
  }

  const { key, baseKey } = inboxOfferRoleKeys(offer, state, scan);
  if (key === null) return null;

  const title = offer.title ?? offer.role ?? '';
  const requisition = scan.requisitionIdsForDedup({
    url,
    text: title,
    requisitionId: offer.requisitionId,
  });

  if (
    scan.matchesSeenCompanyRole(
      {
        key,
        baseKey,
        seen: state.runRoles,
        requisitions: state.seenCompanyRoleRequisitions,
        locatedRequisitions: state.locatedRequisitionsByBase,
        languages: state.seenCompanyRoleLanguages,
        locatedLanguages: state.locatedLanguagesByBase,
      },
      requisition,
      [],
    )
  ) {
    return 'role';
  }
  return null;
}

/** Mark offer as admitted for the rest of this ingest/scan batch. */
export function inboxAdmitOffer(offer, state, scan) {
  const urlKey = scan.seenJobKey(offer.url || '');
  if (urlKey) {
    state.seen.add(urlKey);
    state.runUrlKeys.add(urlKey);
  }
  const { key } = inboxOfferRoleKeys(offer, state, scan);
  if (key) state.runRoles.add(key);
}