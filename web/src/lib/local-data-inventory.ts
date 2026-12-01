/**
 * What career-ops creates at each stage, and how to clear it.
 * Shown on /local (Guide) and /local/setup#data — keep in sync with
 * local/reset-*.mjs headers and docs/portal-expansion-plan.md.
 * Client-safe (no node:).
 */

export type DataFile = {
  path: string;
  note: string;
};

export type DataStage = {
  id: string;
  title: string;
  when: string;
  creates: DataFile[];
};

export type ClearCommand = {
  label: string;
  command: string;
  danger?: "soft" | "hard";
  note?: string;
};

/** Files written (or updated) as you scan → evaluate → CV → apply. */
export const DATA_STAGES: DataStage[] = [
  {
    id: "discover",
    title: "Discover / scan",
    when: "india-scan, npm run scan, career-page / startup scanners",
    creates: [
      { path: "data/pipeline.md", note: "Pending + Processed inbox of job URLs" },
      { path: "data/scan-history.tsv", note: "URL dedup — seen once, won't reappear as new" },
      { path: "data/scan-runs.tsv", note: "Per-run counters (for stats)" },
      { path: "data/portal-health.tsv", note: "Optional board health snapshots" },
      { path: "data/companies.tsv", note: "Employer directory (after harvest)" },
      { path: "local/india-scan/.browser-data/", note: "Chrome login cookies for Indian boards (keep)" },
    ],
  },
  {
    id: "parse",
    title: "Parse / extract JD",
    when: "pipeline extract, extract-jd.mjs, archive-posting",
    creates: [
      { path: "jds/*.md (or .pdf)", note: "Archived job description text / capture" },
      { path: "batch/liveness-*.txt", note: "Throw-away liveness check lists" },
    ],
  },
  {
    id: "evaluate",
    title: "Evaluate",
    when: "/career-ops pipeline, oferta, auto-pipeline",
    creates: [
      { path: "reports/NNN-company-date.md", note: "A–G score report + archived JD" },
      { path: "reports/NNN-RESERVED.md", note: "Temporary number lock (parallel workers)" },
      { path: "batch/tracker-additions/*.tsv", note: "Pending tracker rows (then merged/)" },
      { path: "data/applications.md", note: "Applications tracker (via merge-tracker.mjs)" },
      { path: "data/status-log.tsv", note: "Status change ledger (set-status.mjs)" },
      { path: "data/discard.log", note: "Optional discard notes from pre-screen skips" },
    ],
  },
  {
    id: "cv",
    title: "CV / PDF",
    when: "score ≥ auto_pdf_score_threshold; format = cv.output_format (html|latex|both|text)",
    creates: [
      { path: "output/cv-*.pdf / .html", note: "HTML path (cv.output_format: html or both)" },
      { path: "output/cv-*.pdf / .tex", note: "LaTeX/smallcaps path (latex or both)" },
      { path: "local/cv-payload-*.json", note: "Optional LaTeX payload (gitignored local/)" },
      { path: "data/pdf-index.tsv", note: "Links report # → PDF for the web UI" },
    ],
  },
  {
    id: "apply",
    title: "Apply / follow-up",
    when: "apply, followup, outcome, contacto",
    creates: [
      { path: "data/follow-ups.md", note: "Follow-up cadence tracker" },
      { path: "data/active-interviews.md", note: "Live interview notes (if used)" },
      { path: "data/outcomes/", note: "Archived outcome packs" },
      { path: "data/contacts.tsv", note: "Saved recruiters / HMs (gitignored PII)" },
      { path: "data/network.md", note: "Long-term LinkedIn relationship tracker (gitignored PII)" },
      { path: "interview-prep/*.md", note: "Company prep + story-bank" },
    ],
  },
];

/** Never wiped by reset scripts — listed so the UI is honest. */
export const NEVER_AUTO_CLEAR: DataFile[] = [
  { path: "cv.md", note: "Canonical CV" },
  { path: "config/profile.yml", note: "Profile / comp / location" },
  { path: "modes/_profile.md, modes/_custom.md", note: "Targeting + house rules" },
  { path: "portals.yml", note: "Scanner filters + tracked companies" },
  { path: "local/india-scan/config.yml", note: "India keywords / cities" },
  { path: "local/india-scan/.browser-data/", note: "Board logins — re-login if you delete this" },
  { path: "article-digest.md, writing-samples/", note: "Proof points / voice" },
];

/** Copy-paste clear commands (repo root). Prefer --dry-run first. */
export const CLEAR_COMMANDS: ClearCommand[] = [
  {
    label: "Preview discovery reset (no writes)",
    command: "node local/reset-scan-inbox.mjs --dry-run",
    danger: "soft",
  },
  {
    label: "Pending list only (pipeline.md)",
    command: "node local/reset-scan-inbox.mjs --yes --pipeline-only",
    danger: "soft",
    note: "Keeps scan-history — URLs won't reappear as new",
  },
  {
    label: "Scan history only (dedup)",
    command: "node local/reset-scan-inbox.mjs --yes --history-only",
    danger: "hard",
    note: "Same URLs can show up as new on the next scan",
  },
  {
    label: "Scan-run counters only",
    command: "node local/reset-scan-inbox.mjs --yes --runs-only",
    danger: "soft",
  },
  {
    label: "Full discovery (pipeline + history + runs)",
    command: "node local/reset-scan-inbox.mjs --yes",
    danger: "hard",
    note: "Does not touch reports or the applications tracker",
  },
  {
    label: "Liveness temp files only",
    command: "node local/reset-scan-inbox.mjs --yes --liveness-temps-only",
    danger: "soft",
  },
  {
    label: "Preview evaluation reset",
    command: "node local/reset-evaluations.mjs --dry-run",
    danger: "soft",
  },
  {
    label: "Reports only",
    command: "node local/reset-evaluations.mjs --yes --reports-only",
    danger: "hard",
  },
  {
    label: "Applications tracker only",
    command: "node local/reset-evaluations.mjs --yes --tracker-only",
    danger: "hard",
  },
  {
    label: "Reports + tracker",
    command: "node local/reset-evaluations.mjs --yes",
    danger: "hard",
    note: "Keeps pipeline + scan-history",
  },
  {
    label: "Reports + tracker + tracker-additions TSVs + output/ PDFs",
    command: "node local/reset-evaluations.mjs --yes --also-tracker-additions --also-output",
    danger: "hard",
  },
  {
    label: "Everything operational (discovery + evaluations + output/ PDFs)",
    command: "node local/reset-all.mjs --yes",
    danger: "hard",
    note: "Default also clears output/ and tracker-additions. Keeps cv.md, profile, portals, jds/, board logins. Opt out: --keep-output",
  },
  {
    label: "Generated CVs only (output/)",
    command: "find output -type f ! -name '.gitkeep' -delete",
    danger: "soft",
    note: "Also the default for reset-all; use --keep-output to skip",
  },
];

/** Manual clears the scripts intentionally leave alone. */
export const MANUAL_CLEAR: ClearCommand[] = [
  {
    label: "Archived JDs (optional)",
    command: "rm -i jds/*",
    danger: "hard",
    note: "Not wiped by reset-evaluations — delete only if you mean it",
  },
  {
    label: "PDF index for the web UI",
    command: "rm -i data/pdf-index.tsv",
    danger: "soft",
  },
  {
    label: "Company directory harvest",
    command: "rm -i data/companies.tsv",
    danger: "soft",
    note: "Rebuild with: node local/companies.mjs",
  },
  {
    label: "Follow-ups / status log (careful)",
    command: "rm -i data/follow-ups.md data/status-log.tsv",
    danger: "hard",
  },
];
