import { ScrapeMarketTeaser } from "@/components/analytics/scrape-market-panel";
import { LocalAccessBlocksPanel } from "@/components/local-tools/local-access-blocks-panel";
import { LocalPageShell } from "@/components/local-tools/local-page-shell";
import { LocalIndiaPanel } from "@/components/local-tools/local-india-panel";
import { readScrapeMarketStats } from "@/lib/scrape-market-server";

export const dynamic = "force-dynamic";

export default function LocalIndiaPage() {
  const marketStats = readScrapeMarketStats("india");
  return (
    <LocalPageShell
      eyebrow="Step 3 of 13"
      title="Discover in India"
      description="Naukri, LinkedIn, Peerlist, Cutshort, Hirist, Instahyre, foundit, Indeed India and Wellfound. Free browser scrapers, no AI."
    >
      <LocalIndiaPanel />
      <div className="mt-6">
        <LocalAccessBlocksPanel />
      </div>
      <div className="mt-6">
        <ScrapeMarketTeaser metrics={marketStats} />
      </div>
    </LocalPageShell>
  );
}
