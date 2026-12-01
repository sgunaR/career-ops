import fs from "node:fs";
import path from "node:path";
import { atomicWrite, atomicWriteWithBackup } from "@/lib/core/safe-write";
import { careerOpsRoot } from "@/lib/career-ops";
import {
  parseNetwork,
  serializeNetwork,
  emptyNetworkDoc,
  addPerson,
  patchPerson,
  logTouch,
  setReferralAction,
  withdrawRequest,
} from "@/lib/network.mjs";

export function networkPath(): string {
  return path.join(careerOpsRoot(), "data", "network.md");
}

export function readNetworkFile(): string | null {
  const file = networkPath();
  try {
    return fs.readFileSync(file, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") return null;
    throw err;
  }
}

export function loadNetwork(today?: string) {
  const content = readNetworkFile();
  return parseNetwork(content ?? "", today ? { today } : undefined);
}

export function writeNetworkPeople(people: Array<Record<string, unknown>>): void {
  const file = networkPath();
  const content = people.length ? serializeNetwork(people) : emptyNetworkDoc();
  if (fs.existsSync(file)) atomicWriteWithBackup(file, content);
  else atomicWrite(file, content);
}

export function createPerson(input: Record<string, unknown>, today?: string) {
  const { people } = loadNetwork(today);
  const next = addPerson(people, input, today ? { today } : undefined);
  writeNetworkPeople(next);
  return parseNetwork(serializeNetwork(next), today ? { today } : undefined);
}

export function updatePerson(n: number, patch: Record<string, unknown>, today?: string) {
  const { people } = loadNetwork(today);
  const next = patchPerson(people, n, patch);
  if (!next) return null;
  writeNetworkPeople(next);
  return parseNetwork(serializeNetwork(next), today ? { today } : undefined);
}

export function touchPerson(
  n: number,
  touch: { date?: string; note?: string; next?: string; stage?: string; daysUntilNext?: number },
  today?: string,
) {
  const { people } = loadNetwork(today);
  const next = logTouch(people, n, touch, today ? { today } : undefined);
  if (!next) return null;
  writeNetworkPeople(next);
  return parseNetwork(serializeNetwork(next), today ? { today } : undefined);
}

export function referralPerson(n: number, action: "ready" | "asked", note?: string, today?: string) {
  const { people } = loadNetwork(today);
  const next = setReferralAction(people, n, action, { today, note });
  if (!next) return null;
  writeNetworkPeople(next);
  return parseNetwork(serializeNetwork(next), today ? { today } : undefined);
}

export function withdrawPerson(n: number, note?: string, today?: string) {
  const { people } = loadNetwork(today);
  const next = withdrawRequest(people, n, { today, note });
  if (!next) return null;
  writeNetworkPeople(next);
  return parseNetwork(serializeNetwork(next), today ? { today } : undefined);
}

/** Track a connection request you just sent from a suggestion or profile visit. */
export function trackRequest(input: Record<string, unknown>, today?: string) {
  return createPerson(
    {
      ...input,
      stage: "requested",
      why: input.why || "Connection request sent — waiting for accept",
      notes: input.notes || "Requested via LinkedIn",
    },
    today,
  );
}
