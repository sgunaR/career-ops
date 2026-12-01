import { readCompaniesDirectory } from "@/lib/companies-directory";
import { careerOpsRoot } from "@/lib/career-ops";
import { readRememberedCli } from "@/lib/remembered-cli.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Read-only company directory (data/companies.tsv). */
export async function GET() {
  const dir = readCompaniesDirectory();
  const envCli = process.env.CAREER_OPS_CLI || readRememberedCli(careerOpsRoot());
  return Response.json({ ...dir, envCli: envCli || null });
}
