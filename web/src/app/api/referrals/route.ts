import { readJsonObject } from "@/lib/json-body";
import {
  loadReferralDailyView,
  markReferralPerson,
  runReferralDailyDiscover,
} from "@/lib/referral-daily-server";
import { referralJobAction } from "@/lib/referral-people-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    if (url.searchParams.get("run") === "1") {
      const refresh = url.searchParams.get("refresh") === "1";
      const fillFunnel = url.searchParams.get("fill") === "1";
      const data = await runReferralDailyDiscover({
        refresh,
        fillFunnel,
        topUp: !refresh && !fillFunnel,
      });
      return Response.json(data);
    }
    const data = loadReferralDailyView();
    return Response.json(data);
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "referrals failed" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const body = await readJsonObject<{
    action?: string;
    linkedin?: string;
    status?: string;
    note?: string;
    refresh?: boolean;
    fillFunnel?: boolean;
    topUp?: boolean;
    n?: unknown;
    from?: unknown;
    to?: unknown;
  }>(req);
  if (!body) return Response.json({ error: "bad json" }, { status: 400 });

  try {
    const action = (body.action || "").toLowerCase();
    if (action === "people" || action === "find" || action === "move") {
      return await referralJobAction(action, body.n, body.from, body.to);
    }
    if (action === "run") {
      const data = await runReferralDailyDiscover({
        refresh: !!body.refresh,
        fillFunnel: !!body.fillFunnel,
        topUp: body.topUp !== false && !body.refresh && !body.fillFunnel,
      });
      return Response.json(data);
    }
    if (action === "mark") {
      if (!body.linkedin || !body.status) {
        return Response.json({ error: "linkedin and status required" }, { status: 400 });
      }
      const data = markReferralPerson(body.linkedin, body.status, body.note);
      return Response.json(data);
    }
    return Response.json({ error: "unknown action" }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "referrals failed" },
      { status: 500 },
    );
  }
}