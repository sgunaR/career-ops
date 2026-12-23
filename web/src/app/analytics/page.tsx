import { readFileSync } from "node:fs";
import { join } from "node:path";
import { careerOpsRoot, readApplications, readApplicationStatusLog, readStatusLog, type Application } from "@/lib/career-ops";
import { PipelineSankey } from "@/components/analytics/pipeline-sankey";
import { canonStatus } from "@/lib/format";
import { cumulativeProgressWithHistory } from "@/lib/funnel-tiles.mjs";
import { analyticsApplications } from "@/lib/analytics-data";
import { computeProgressMetrics, computeStatsMetrics, generateInsights, resolveAnalyticsView } from "@/lib/analytics-metrics.mjs";
import { readProfileArchetypes } from "@/lib/profile-archetypes.mjs";
import { AnalyticsShell, ProgressPanel, StatsPanel } from "@/components/analytics-view";
import { FunnelRates } from "@/components/analytics/funnel-rates";
import { SearchInsights } from "@/components/analytics/search-insights";
import { PostingCalendar } from "@/components/analytics/posting-calendar";
import { ScrapeMarketPanel } from "@/components/analytics/scrape-market-panel";
import { analyzePostings, parseScanHistory } from "@/lib/posting-season.mjs";
import { readScrapeMarketStats } from "@/lib/scrape-market-server";

export const dynamic = "force-dynamic";

export default async function Analytics({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // Not pipelineSummary: besides the tracker it parses all of
  // data/scan-history.tsv (append-only, one row per posting ever seen) to date
  // the inbox, and no analytics view reads the inbox.
  const applications = readApplications();
  // One URL contract for all three views. Each view owns its reads, as on main:
  // an incomplete Progress core install must not take Insights/Search stats down.
  const view = resolveAnalyticsView(params.view);
  return (
    <AnalyticsShell total={applications.length} view={view}>
      {view === "insights" ? (
        <SearchInsights />
      ) : view === "calendar" ? (
        <CalendarView params={params} />
      ) : view === "search-stats" ? (
        <SearchStatsView applications={applications} />
      ) : view === "market" ? (
        <ScrapeMarketPanel metrics={readScrapeMarketStats("india")} />
      ) : (
        <ProgressView applications={applications} />
      )}
    </AnalyticsShell>
  );
}

async function ProgressView({ applications }: { applications: Application[] }) {
  const achievements = await cumulativeProgressWithHistory(
    applications.map((app) => ({ n: app.n, status: canonStatus(app.status) })),
    readApplicationStatusLog(),
  );
  return (
    <>
      <ProgressPanel metrics={computeProgressMetrics(applications, achievements)} />
      <PipelineSankey applications={applications} statusLog={readStatusLog()} />
      <FunnelRates />
    </>
  );
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function CalendarView({ params }: { params: Record<string, string | string[] | undefined> }) {
  const text = readFileSync(join(careerOpsRoot(), "data/scan-history.tsv"), "utf8");
  const report = analyzePostings(parseScanHistory(text), { board: one(params.board), role: one(params.role) });
  return <PostingCalendar report={report} />;
}

function SearchStatsView({ applications }: { applications: Application[] }) {
  // Grouped by the archetypes in the user's modes/_profile.md. An unreadable
  // profile throws here rather than showing every role as ungrouped.
  const stats = computeStatsMetrics(analyticsApplications(applications), readProfileArchetypes(careerOpsRoot()));
  return <StatsPanel metrics={stats} insights={generateInsights(stats)} />;
}
