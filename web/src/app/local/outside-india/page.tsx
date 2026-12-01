import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalOutsideIndiaPanel } from "@/components/local-tools/local-outside-india-panel";

export const dynamic = "force-dynamic";

export default function LocalOutsideIndiaPage() {
  return (
    <LocalPageShell
      eyebrow="Step 2 of 13"
      title="Discover outside India"
      description="Startups (2A) and remote job boards (2B) for worldwide discovery. Single-employer careers sites are step 2C — Career pages in the Local menu. Everything lands in Pipeline."
    >
      <LocalOutsideIndiaPanel />
    </LocalPageShell>
  );
}
