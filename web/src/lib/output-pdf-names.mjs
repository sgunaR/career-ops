import path from "node:path";
import { walkOutputEntries } from "../../../lib/output-layout.mjs";

/**
 * PDF paths relative to output/ (includes output/YYYY/MM/DD/… nesting).
 * @param {string} outputDir
 * @param {(abs: string, outputDir: string) => boolean} isRegularFile
 * @returns {string[]}
 */
export function listOutputPdfNames(outputDir, isRegularFile) {
  try {
    return walkOutputEntries(outputDir, { extensions: /\.pdf$/i })
      .filter((e) => isRegularFile(e.abs, outputDir))
      .map((e) => e.rel);
  } catch (err) {
    if (err && err.code === "ENOENT") return [];
    throw err;
  }
}
