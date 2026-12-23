import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalCleanupPanel } from "@/components/local-tools/local-cleanup-panel";

export const dynamic = "force-dynamic";

export default function LocalCleanupPage() {
  return (
    <LocalPageShell
      eyebrow="Step 13 of 13"
      title="Cleanup & resets"
      description="Preview or run every reset script from the browser. Install once into local/, then use Preview (dry-run) or Run — logs stream live below."
    >
      <LocalCleanupPanel />
    </LocalPageShell>
  );
}