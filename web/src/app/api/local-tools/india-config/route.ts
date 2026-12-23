import { careerOpsRoot } from "@/lib/career-ops";
import { readIndiaScanConfigSummary } from "@/lib/india-scan-config-summary.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(readIndiaScanConfigSummary(careerOpsRoot()));
}