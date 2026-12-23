/**
 * Date-nested layout under output/: output/YYYY/MM/DD/{artifact}
 *
 * Keep in sync with ../lib/output-layout.mjs (web Turbopack root cannot import sibling lib/).
 */
import * as fs from "node:fs";
import { join, resolve } from "node:path";

function isRealDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const when = new Date(`${m[0]}T00:00:00Z`);
  return when.getUTCFullYear() === y && when.getUTCMonth() === mo - 1 && when.getUTCDate() === d;
}

/** @returns {[string, string, string]} year, month, day */
export function dateOutputRelSegments(date) {
  if (!isRealDate(date)) throw new Error(`Invalid date "${date}": expected YYYY-MM-DD.`);
  const parts = date.split("-");
  return [parts[0], parts[1], parts[2]];
}

/** Repo-relative POSIX path: output/2026/12/23/file.pdf */
export function datedOutputRelPath(date, basename) {
  const segs = dateOutputRelSegments(date);
  return ["output", ...segs, basename].join("/");
}

/** Absolute path under data root. */
export function joinDatedOutputAbs(dataRoot, date, basename) {
  return join(dataRoot, "output", ...dateOutputRelSegments(date), basename);
}

export function isDateNestDirChain(segments) {
  return (
    segments.length === 3 &&
    /^\d{4}$/.test(segments[0]) &&
    /^(0[1-9]|1[0-2])$/.test(segments[1]) &&
    /^(0[1-9]|[12]\d|3[01])$/.test(segments[2])
  );
}

/**
 * Whether to descend into a subdirectory of output/ (relative path from output/).
 */
export function shouldRecurseOutputSubdir(relFromOutput) {
  const parts = relFromOutput.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "diagnostics") return true;
  if (parts.length === 1 && /^\d{4}$/.test(parts[0])) return true;
  if (parts.length === 2 && /^\d{4}$/.test(parts[0]) && /^(0[1-9]|1[0-2])$/.test(parts[1])) return true;
  if (isDateNestDirChain(parts)) return true;
  return false;
}

/**
 * @param {string} outputDir absolute path to output/
 * @param {{ extensions?: RegExp }} [opts]
 * @returns {{ basename: string, rel: string, abs: string }[]}
 */
export function walkOutputEntries(outputDir, { extensions = /\.(pdf|html|tex|md)$/i } = {}) {
  const results = [];
  const outputRoot = resolve(outputDir);
  if (!fs.existsSync(outputRoot)) return results;
  function walk(current, relPrefix) {
    for (const ent of fs.readdirSync(current, { withFileTypes: true })) {
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        if (shouldRecurseOutputSubdir(rel)) walk(join(current, ent.name), rel);
      } else if (extensions.test(ent.name)) {
        results.push({ basename: ent.name, rel, abs: join(current, ent.name) });
      }
    }
  }
  walk(outputRoot, "");
  return results;
}