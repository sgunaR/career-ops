import { careerOpsRoot, findApplication, readReport } from "@/lib/career-ops";
import { runSetStatus } from "@/lib/core-cli";
import { resolveCodeRoot } from "@/lib/core/code-root.mjs";
import { canonicalizeStatus } from "@/lib/core/states";
import { atomicWrite } from "@/lib/core/safe-write";
import { todayISO } from "@/lib/referral-daily.mjs";
import { findReferralPeople, loadReferralPeople } from "@/lib/referral-people.mjs";
import { REFERRAL_ASKED, referralMoveArgs, shownStatus } from "@/lib/referral-stage.mjs";
import { parseCliJson, trackerRowArg } from "@/lib/status-cli.mjs";

// The scan browser holds one profile, so two searches cannot run at once.
let searching = false;

/** The per-job referral actions of /api/referrals: people, find, move. */
export async function referralJobAction(action: string, n: unknown, from?: unknown, to?: unknown): Promise<Response> {
  const row = trackerRowArg(n);
  if (!row) return Response.json({ error: "n must be a tracker row number" }, { status: 400 });
  const app = findApplication(row);
  if (!app) return Response.json({ error: `No tracker row ${row}` }, { status: 404 });
  const dataRoot = careerOpsRoot();

  if (action === "move") {
    const target = typeof to === "string" ? (to === REFERRAL_ASKED ? to : canonicalizeStatus(to)) : null;
    if (!target) return Response.json({ error: "to must be a status" }, { status: 400 });
    // The status the page showed. A row another session moved is refused.
    if (shownStatus(app) !== from) return Response.json({ error: "The row changed", code: "status-changed" }, { status: 409 });
    const args = referralMoveArgs(app, target, todayISO());
    let followupSeeded;
    if (args) {
      const { code, stdout, stderr } = await runSetStatus(["--row", row, ...args, "--expect-status", app.status, "--source", "web", "--detach-jd-archive", "--json"]);
      if (code !== 0) {
        console.error(`/api/referrals: set-status.mjs exited ${code}: ${stderr.trim() || stdout.trim()}`);
        return Response.json({ error: "The tracker was not updated. Reload and try again." }, { status: code === 4 ? 503 : code === 3 ? 409 : 500 });
      }
      const seed = parseCliJson(stdout)?.followupSeeded as { seeded?: unknown; nextDate?: unknown; reason?: unknown } | null | undefined;
      if (seed) followupSeeded = { seeded: seed.seeded, nextDate: seed.nextDate, reason: seed.reason };
    }
    return Response.json({ ok: true, status: target, followupSeeded });
  }

  const report = readReport(row)?.content ?? "";
  if (action === "people") return Response.json(loadReferralPeople(dataRoot, app, report));

  if (searching) return Response.json({ error: "A people search is already running." }, { status: 409 });
  searching = true;
  try {
    return Response.json(await findReferralPeople({
      dataRoot,
      codeRoot: resolveCodeRoot(process.cwd(), process.env),
      app,
      report,
      day: todayISO(),
      writeFile: (file: string, data: string) => { atomicWrite(file, data); },
    }));
  } finally {
    searching = false;
  }
}
