import { readJsonObject } from "@/lib/json-body";
import { careerOpsRoot } from "@/lib/career-ops";
import { draftReferralMessage } from "@/lib/network.mjs";
import { readCandidate } from "@/lib/referral-people.mjs";
import {
  loadNetwork,
  createPerson,
  updatePerson,
  touchPerson,
  referralPerson,
  withdrawPerson,
  trackRequest,
} from "@/lib/network-server";
import { loadNetworkIntel } from "@/lib/network-intel-server";
import { discoverNetworkPeople, enrichNetworkPastes } from "@/lib/network-discover-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    if (url.searchParams.get("discover") === "1") {
      const data = await discoverNetworkPeople({
        domain: url.searchParams.get("domain") || null,
      });
      return Response.json(data);
    }
    const intel = url.searchParams.get("intel") === "1";
    if (intel) {
      const data = await loadNetworkIntel();
      return Response.json(data);
    }
    const data = loadNetwork();
    const { pitch } = readCandidate(careerOpsRoot());
    return Response.json({
      ok: true,
      ...data,
      drafts: Object.fromEntries(
        (data.referralReady ?? []).map((p) => [p.n, draftReferralMessage(p, pitch)]),
      ),
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to read network" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const body = await readJsonObject<{
    action?: string;
    n?: number;
    name?: string;
    company?: string;
    type?: string;
    linkedin?: string;
    why?: string;
    stage?: string;
    next?: string;
    notes?: string;
    note?: string;
    date?: string;
    daysUntilNext?: number;
    lastTouch?: string;
    text?: string;
    domain?: string;
    companyHint?: string;
  }>(req);
  if (!body) return Response.json({ error: "bad json" }, { status: 400 });

  try {
    const action = (body.action || "add").toLowerCase();

    if (action === "enrich-paste") {
      const data = await enrichNetworkPastes({
        text: body.text,
        domain: body.domain || null,
        companyHint: body.companyHint,
      });
      return Response.json(data);
    }

    if (action === "add") {
      const data = createPerson({
        name: body.name,
        company: body.company,
        type: body.type,
        linkedin: body.linkedin,
        why: body.why,
        stage: body.stage,
        next: body.next,
        notes: body.notes,
      });
      return Response.json({ ok: true, ...data });
    }

    if (action === "track-request") {
      const data = trackRequest({
        name: body.name,
        company: body.company,
        type: body.type || "peer",
        linkedin: body.linkedin,
        why: body.why,
        notes: body.notes,
      });
      return Response.json({ ok: true, ...data });
    }

    const n = Number(body.n);
    if (!Number.isInteger(n) || n < 1) {
      return Response.json({ error: "n (person #) required" }, { status: 400 });
    }

    if (action === "patch") {
      const data = updatePerson(n, {
        name: body.name,
        company: body.company,
        type: body.type,
        linkedin: body.linkedin,
        why: body.why,
        stage: body.stage,
        next: body.next,
        notes: body.notes,
        lastTouch: body.lastTouch,
      });
      if (!data) return Response.json({ error: `person #${n} not found` }, { status: 404 });
      return Response.json({ ok: true, ...data });
    }

    if (action === "touch") {
      const data = touchPerson(n, {
        date: body.date,
        note: body.note || body.notes,
        next: body.next,
        stage: body.stage,
        daysUntilNext: body.daysUntilNext,
      });
      if (!data) return Response.json({ error: `person #${n} not found` }, { status: 404 });
      return Response.json({ ok: true, ...data });
    }

    if (action === "referral-ready") {
      const data = referralPerson(n, "ready");
      if (!data) return Response.json({ error: `person #${n} not found` }, { status: 404 });
      return Response.json({ ok: true, ...data });
    }

    if (action === "ask-referral") {
      const data = referralPerson(n, "asked", body.note);
      if (!data) return Response.json({ error: `person #${n} not found` }, { status: 404 });
      const person = data.people.find((p) => p.n === n);
      return Response.json({
        ok: true,
        ...data,
        draft: person ? draftReferralMessage(person, readCandidate(careerOpsRoot()).pitch) : null,
      });
    }

    if (action === "withdraw") {
      const data = withdrawPerson(n, body.note);
      if (!data) return Response.json({ error: `person #${n} not found` }, { status: 404 });
      return Response.json({ ok: true, ...data });
    }

    return Response.json(
      {
        error:
          "action must be add | track-request | patch | touch | referral-ready | ask-referral | withdraw",
      },
      { status: 400 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network write failed";
    const status = /required|must be|already tracking/i.test(msg) ? 400 : 500;
    return Response.json({ error: msg }, { status });
  }
}
