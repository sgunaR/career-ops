import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalCareerPagesPanel } from "@/components/local-tools/local-career-pages-panel";

export const dynamic = "force-dynamic";

export default function LocalCareersPage() {
  return (
    <LocalPageShell
      eyebrow="Step 2C of 13"
      title="Company career pages"
      description="Scan one employer's own careers site or ATS (SAP, EY, Advance Auto Parts, …). Use this when you are targeting specific companies — not for daily volume."
    >
      <LocalCareerPagesPanel />
    </LocalPageShell>
  );
}