import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalCompaniesPanel } from "@/components/local-tools/local-companies-panel";

export const dynamic = "force-dynamic";

export default function LocalCompaniesPage() {
  return (
    <LocalPageShell
      eyebrow="Employer intelligence"
      title="Company directory"
      description="Employers from your scans, sorted into product, services, startup, or mixed—with SAP partner signals where we have them. Refresh runs harvest plus AI so the list stays solid for targeting."
    >
      <LocalCompaniesPanel />
    </LocalPageShell>
  );
}
