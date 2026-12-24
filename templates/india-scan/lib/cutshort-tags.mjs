/**
 * Cutshort profile "Job category" multi-select encodes many tags in one `tags=` query value.
 * Hyphens separate tags; each tag uses `_` instead of `-` (slashes kept). Example:
 *   frontend-backend-fullstack-…-systems/embedded/iot-…-big_data-…
 */

/**
 * @param {string} combinedParam — raw ?tags= value (may be URI-encoded)
 * @param {string[]} knownCanonicalTags — tag `_id` list from app-props
 */
export function parseCombinedTagsParam(combinedParam, knownCanonicalTags) {
  const known = [...knownCanonicalTags].sort((a, b) => b.length - a.length);
  let rest = decodeURIComponent(combinedParam || '').toLowerCase();
  /** @type {string[]} */
  const found = [];
  while (rest.length) {
    let canon = '';
    let consumed = '';
    for (const t of known) {
      const underscored = t.toLowerCase();
      const alt = t.replace(/-/g, '_').toLowerCase();
      if (rest.startsWith(underscored)) {
        if (underscored.length > consumed.length) {
          consumed = underscored;
          canon = t;
        }
      } else if (rest.startsWith(alt)) {
        if (alt.length > consumed.length) {
          consumed = alt;
          canon = t;
        }
      }
    }
    if (!canon) {
      return { tags: found, error: `unparsed suffix: ${rest.slice(0, 60)}` };
    }
    found.push(canon);
    rest = rest.slice(consumed.length);
    if (rest.startsWith('-')) rest = rest.slice(1);
  }
  return { tags: found, error: null };
}

/** Canonical tag id (hyphens) → value for ?tags= (underscores; slashes unchanged). */
export function tagToProfileTagsParam(canonicalTag) {
  return String(canonicalTag).replace(/-/g, '_');
}

/** @param {string[]} canonicalTags */
export function buildCombinedTagsParam(canonicalTags) {
  return canonicalTags.map((t) => tagToProfileTagsParam(t)).join('-');
}

/**
 * @param {string} profileJobsUrl — full https://cutshort.io/profile/all-jobs?tags=…
 * @param {string[]} knownCanonicalTags
 */
export function tagsFromProfileJobsUrl(profileJobsUrl, knownCanonicalTags) {
  try {
    const u = new URL(profileJobsUrl);
    const param = u.searchParams.get('tags');
    if (!param) return { tags: [], combined: '', error: 'no tags= in URL' };
    const parsed = parseCombinedTagsParam(param, knownCanonicalTags);
    return { ...parsed, combined: param, profileUrl: `${u.origin}${u.pathname}` };
  } catch (e) {
    return { tags: [], combined: '', error: e.message };
  }
}

/** @param {object} row — findjobs API result */
export function jobFromFindjobsRow(row) {
  const exp = row.expRange;
  const expText =
    exp && typeof exp.min === 'number'
      ? exp.showOnlyMin
        ? `${exp.min}+ yrs`
        : `${exp.min} - ${exp.max ?? exp.maxVanity ?? exp.min} yrs`
      : '';
  const company =
    row.company ||
    row.companyName ||
    row.hiringCompany?.name ||
    row.createdBy?.companyName ||
    '';
  return {
    url: row.public_url || row.publicUrl || '',
    title: row.headline || row.aiGeneratedData?.jobHeadline || '',
    company: typeof company === 'string' ? company : company?.name || '',
    location: Array.isArray(row.locations) ? row.locations.join(', ') : '',
    experienceText: expText,
  };
}