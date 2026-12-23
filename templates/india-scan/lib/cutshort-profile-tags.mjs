import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { INDIA_SCAN_ROOT } from './paths.mjs';

/**
 * Cutshort logged-in profile job categories (`?tags=` values).
 *
 * @param {{
 *   cutshort_profile_tags?: string[];
 *   cutshort_profile_filter_path?: string;
 * }} config
 * @returns {{ tags: string[], source: string }}
 */
export function resolveCutshortProfileTagList(config) {
  const explicit = config?.cutshort_profile_tags;
  if (Array.isArray(explicit) && explicit.length) {
    return {
      tags: explicit.map((t) => String(t).trim()).filter(Boolean),
      source: 'config.cutshort_profile_tags',
    };
  }

  const filterPath = config?.cutshort_profile_filter_path
    ? String(config.cutshort_profile_filter_path)
    : join(INDIA_SCAN_ROOT, 'cutshort-profile-filter.json');

  if (!existsSync(filterPath)) {
    return {
      tags: [],
      source: `missing ${filterPath} (copy cutshort-profile-filter.example.json or set cutshort_profile_tags)`,
    };
  }

  let doc;
  try {
    doc = JSON.parse(readFileSync(filterPath, 'utf8'));
  } catch {
    return { tags: [], source: `invalid JSON: ${filterPath}` };
  }

  const categories = Array.isArray(doc.categories) ? doc.categories : [];
  const tags = categories
    .filter((c) => c && c.enabled === true && c.tag)
    .map((c) => String(c.tag).trim())
    .filter(Boolean);

  const rel = filterPath.startsWith(INDIA_SCAN_ROOT)
    ? filterPath.slice(INDIA_SCAN_ROOT.length + 1)
    : filterPath;

  return { tags, source: rel || filterPath };
}