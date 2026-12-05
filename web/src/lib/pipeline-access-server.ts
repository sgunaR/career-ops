import fs from "node:fs";
import path from "node:path";
import { careerOpsRoot, readInbox } from "@/lib/career-ops";
import { computeAccessBlockStats } from "@/lib/pipeline-access-stats.mjs";

export function readPipelineAccessStats() {
  const root = careerOpsRoot();
  const file = path.join(root, "data", "pipeline.md");
  try {
    if (!fs.existsSync(file)) return computeAccessBlockStats([]);
  } catch {
    return computeAccessBlockStats([]);
  }
  return computeAccessBlockStats(readInbox());
}