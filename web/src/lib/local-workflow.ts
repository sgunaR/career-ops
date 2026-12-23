/**
 * The job-search flow shown under /local, in order. Mirrors docs/portal-expansion-plan.md
 * (same step numbers, same names) so the guide, the tabs and the pager cannot drift.
 * Safe for client components (no node:).
 */

export type PhaseId = "ready" | "find" | "run" | "apply" | "keep";

export type WorkflowStep = {
  n: number;
  title: string;
  blurb: string;
  href: string;
  phase: PhaseId;
  cli?: string;
  /** A second, alternative CLI command — e.g. "one board" vs "every board at once". */
  cliAlt?: { label: string; command: string };
  chat?: string;
};

export const PHASES: { id: PhaseId; title: string; hint: string }[] = [
  { id: "ready", title: "Get ready", hint: "Once per machine" },
  { id: "find", title: "Find jobs", hint: "Free — no AI tokens" },
  { id: "run", title: "Run it", hint: "Daily habit" },
  { id: "apply", title: "Choose & apply", hint: "AI steps — you stay in control" },
  { id: "keep", title: "Keep it healthy", hint: "Now and then" },
];

export const STEPS: WorkflowStep[] = [
  {
    n: 1,
    title: "Initial setup",
    blurb: "Install tools, set up the India scanner, log in to the boards, check everything is healthy.",
    href: "/local/setup",
    phase: "ready",
    cli: "node doctor.mjs --json",
  },
  {
    n: 2,
    title: "ATS & career pages",
    blurb:
      "Monitor employer ATS boards in portals.yml (including boards discovered from the Levels.fyi ~65k company registry). Run npm run scan for remote aggregators and tracked companies; use this tab for health checks and one-off employer scans.",
    href: "/local/careers",
    phase: "find",
    cli: "npm run scan",
    cliAlt: { label: "Expand tracked boards from Levels.fyi (batched)", command: "npm run discover:levels-batch -- --limit 200" },
  },
  {
    n: 3,
    title: "Discover in India",
    blurb: "Naukri, LinkedIn, Peerlist, Cutshort, Hirist, Instahyre and more — one or two boards a day, or all nine at once for a periodic sweep.",
    href: "/local/india",
    phase: "find",
    cli: "node local/india-scan/run.mjs --board naukri --max-pages 1",
    cliAlt: { label: "All 8 boards at once (weekly sweep, not a daily habit)", command: "node local/india-scan/run.mjs --all --max-pages 1" },
  },
  {
    n: 4,
    title: "Run from the command line",
    blurb: "The daily wave in priority order — copy-paste it, or run each part with a button.",
    href: "/local/run#cli",
    phase: "run",
    cli: "node local/india-scan/run.mjs --board naukri --max-pages 1",
    cliAlt: { label: "All 8 India boards at once", command: "node local/india-scan/run.mjs --all --max-pages 1" },
  },
  {
    n: 5,
    title: "Run from chat",
    blurb: "The same flow driven by Claude Code, Cursor or the Assistant — prompts for every step.",
    href: "/local/run#chat",
    phase: "run",
    chat: "/career-ops pipeline",
  },
  {
    n: 6,
    title: "Shortlist",
    blurb: "Cut the inbox to about 15 roles worth spending AI tokens on.",
    href: "/local/apply#shortlist",
    phase: "apply",
  },
  {
    n: 7,
    title: "Evaluate JDs",
    blurb: "Score each shortlisted job against your CV. Below 4.0 out of 5, don't apply.",
    href: "/local/apply#evaluate",
    phase: "apply",
    chat: "/career-ops pipeline",
  },
  {
    n: 8,
    title: "Generate the CV",
    blurb: "Auto-CV when score ≥ auto_pdf_score_threshold. Format from config/profile.yml → cv.output_format (html | latex | both | text). SAP titles lead with SAP bullets; software/AI with Full-Stack/AI.",
    href: "/local/apply#cv",
    phase: "apply",
    cli: "grep -A2 '^cv:' config/profile.yml | head -5",
    cliAlt: { label: "Force one off in chat", command: "/career-ops pdf" },
    chat: "Generate CV for report NNN (use cv.output_format from profile.yml)",
  },
  {
    n: 9,
    title: "Apply",
    blurb: "Draft the form answers. It stops before Submit — you click it.",
    href: "/local/apply#apply",
    phase: "apply",
    chat: "/career-ops apply",
  },
  {
    n: 10,
    title: "Contacts at the company",
    blurb: "Find the hiring manager, recruiter or peers and draft a short LinkedIn message.",
    href: "/local/apply#contacts",
    phase: "apply",
    cli: "node linkedin-join.mjs --company \"<Company>\"",
    chat: "/career-ops contacto",
  },
  {
    n: 11,
    title: "Cover letter & email",
    blurb: "A tailored cover letter and a formal application email. Drafts only — nothing is sent.",
    href: "/local/apply#cover",
    phase: "apply",
    chat: "/career-ops cover",
  },
  {
    n: 12,
    title: "Track & follow up",
    blurb: "Mark it Applied, then follow up on schedule and log replies and outcomes.",
    href: "/local/apply#track",
    phase: "apply",
    cli: "node set-status.mjs 38 Applied",
    chat: "/career-ops followup",
  },
  {
    n: 13,
    title: "Maintenance",
    blurb: "Health checks, clean-slate resets, updates. Destructive actions ask first.",
    href: "/local/cleanup",
    phase: "keep",
    cli: "node verify-portals.mjs",
  },
];

export type LocalNavTab = {
  href: string;
  label: string;
  /** Step numbers shown beside the label (e.g. "1", "4–5"). */
  steps: string;
  exact?: boolean;
};

/** Inner Local navigation (Companies lives in the app sidebar only). */
export const LOCAL_TABS = [
  { href: "/local", label: "Guide", steps: "", exact: true },
  { href: "/local/setup", label: "Setup", steps: "1" },
  { href: "/local/careers", label: "ATS & careers", steps: "2" },
  { href: "/local/india", label: "India", steps: "3" },
  { href: "/local/run", label: "Run", steps: "4–5" },
  { href: "/local/apply", label: "Apply", steps: "6–12" },
  { href: "/local/cleanup", label: "Cleanup", steps: "13" },
] as const satisfies readonly LocalNavTab[];

/** @deprecated Alias kept for imports that still say LOCAL_GUIDE_TABS. */
export const LOCAL_GUIDE_TABS = LOCAL_TABS;

/** Linear previous / next pager. Company directory is off this path (app nav → Companies). */
export const LOCAL_PATH = LOCAL_TABS;