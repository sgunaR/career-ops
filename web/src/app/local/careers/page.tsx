import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalCareerPagesPanel } from "@/components/local-tools/local-career-pages-panel";

export const dynamic = "force-dynamic";

export default function LocalCareersPage() {
  return (
    <LocalPageShell
      eyebrow="Step 2 of 13"
      title="ATS & career pages"
      description="Monitor employer ATS boards in portals.yml, grow coverage from the Levels.fyi company registry, and run npm run scan. Optional single-employer scans when you are targeting specific companies."
    >
      <LocalCareerPagesPanel />
    </LocalPageShell>
  );
}