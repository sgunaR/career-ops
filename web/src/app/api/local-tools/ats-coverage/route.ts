import { NextResponse } from "next/server";
import { careerOpsRoot } from "@/lib/career-ops";
import { getAtsCoverage } from "@/lib/ats-coverage.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const root = careerOpsRoot();
  return NextResponse.json(getAtsCoverage(root));
}