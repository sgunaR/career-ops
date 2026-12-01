import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot } from "@/lib/career-ops";
import { computeScrapeMarketStats } from "@/lib/scrape-market-stats.mjs";

export function readScrapeMarketStats(lane: "india" | "all" = "india") {
  const file = path.join(careerOpsRoot(), "data", "scan-history.tsv");
  try {
    const text = fs.readFileSync(file, "utf8");
    return computeScrapeMarketStats(text, { lane, status: "added" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return computeScrapeMarketStats("", { lane, status: "added" });
    }
    throw err;
  }
}