import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { loadYaml } from './yaml-document.mjs';

/**
 * Load additional tracked_companies from a sidecar file (too large for portals.yml).
 * `portals.yml` key `tracked_companies_extra` or env CAREER_OPS_TRACKED_EXTRA.
 * Supports .yml/.yaml (tracked_companies: array) or .json ({ entries } or array).
 *
 * @param {object} config  Parsed portals.yml
 * @param {{ dataRoot: string, codeRoot: string }} roots
 * @returns {any[]}
 */
export function loadTrackedCompaniesExtra(config, { dataRoot, codeRoot }) {
  const spec = process.env.CAREER_OPS_TRACKED_EXTRA || config?.tracked_companies_extra;
  if (!spec || typeof spec !== 'string') return [];
  const rel = spec.trim();
  if (!rel) return [];

  const candidates = isAbsolute(rel) ? [rel] : [join(dataRoot, rel), join(codeRoot, rel)];
  const file = candidates.find((p) => existsSync(p));
  if (!file) return [];

  const raw = readFileSync(file, 'utf8');
  if (file.endsWith('.json')) {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.entries)) return parsed.entries;
    if (Array.isArray(parsed?.tracked_companies)) return parsed.tracked_companies;
    return [];
  }
  const parsed = loadYaml(raw);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.tracked_companies)) return parsed.tracked_companies;
  return [];
}