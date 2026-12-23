// Persistente Job-Queue auf PostgreSQL: Leasing mit FOR UPDATE SKIP LOCKED,
// Idempotenzschlüssel, Retry mit exponentiellem Backoff, automatischer
// Wiederanlauf abgelaufener Leases (z. B. nach Absturz oder Neustart).
import { Prisma } from "@prisma/client";
import type { Db } from "./db.js";

export type JobType = "POOL_PAGE" | "RESEARCH_COMPANY" | "SHEETS_SYNC" | "DEDUPE_SYNC";

export interface ClaimedJob {
  id: string;
  key: string;
  type: JobType;
  day: string;
  industryKey: string;
  regionKey: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

export async function enqueue(
  prisma: Db,
  job: { key: string; type: JobType; day: string; industryKey?: string; regionKey?: string; payload: Record<string, unknown>; maxAttempts?: number; runAfter?: Date },
): Promise<boolean> {
  try {
    await prisma.job.create({
      data: {
        key: job.key,
        type: job.type,
        day: job.day,
        industryKey: job.industryKey ?? "",
        regionKey: job.regionKey ?? "",
        payload: job.payload as Prisma.InputJsonValue,
        maxAttempts: job.maxAttempts ?? 4,
        runAfter: job.runAfter ?? new Date(),
      },
    });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false; // bereits vorhanden
    throw error;
  }
}

/** Holt genau einen fälligen Job und least ihn atomar. */
export async function claim(
  prisma: Db,
  owner: string,
  options: { types?: JobType[]; industryKey?: string; regionKey?: string; leaseMs?: number; now?: Date } = {},
): Promise<ClaimedJob | null> {
  const now = options.now ?? new Date();
  const leaseUntil = new Date(now.getTime() + (options.leaseMs ?? 5 * 60_000));
  const types = options.types ?? ["POOL_PAGE", "RESEARCH_COMPANY", "SHEETS_SYNC", "DEDUPE_SYNC"];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "Job" SET status = 'RUNNING', "leaseOwner" = ${owner}, "leaseUntil" = ${leaseUntil},
      attempts = attempts + 1, "updatedAt" = ${now}
    WHERE id = (
      SELECT id FROM "Job"
      WHERE status = 'QUEUED' AND "runAfter" <= ${now}
        AND type = ANY(${types}::text[])
        ${options.industryKey ? Prisma.sql`AND "industryKey" = ${options.industryKey}` : Prisma.empty}
        ${options.regionKey ? Prisma.sql`AND "regionKey" = ${options.regionKey}` : Prisma.empty}
      ORDER BY "runAfter", "createdAt"
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id`;
  if (!rows.length) return null;
  const job = await prisma.job.findUniqueOrThrow({ where: { id: rows[0].id } });
  return {
    id: job.id,
    key: job.key,
    type: job.type as JobType,
    day: job.day,
    industryKey: job.industryKey,
    regionKey: job.regionKey,
    payload: (job.payload ?? {}) as Record<string, unknown>,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
  };
}

export async function complete(prisma: Db, job: ClaimedJob, owner: string): Promise<void> {
  await prisma.job.updateMany({ where: { id: job.id, leaseOwner: owner }, data: { status: "DONE", leaseUntil: null, lastError: "" } });
}

export function retryDelayMs(attempts: number): number {
  return Math.min(30 * 60_000, 15_000 * 2 ** Math.max(0, attempts - 1));
}

/** Fehler: Retry mit Backoff oder endgültig DEAD. Ein Fehler stoppt nie die Queue. */
export async function fail(prisma: Db, job: ClaimedJob, owner: string, error: unknown, now = new Date()): Promise<"RETRY" | "DEAD"> {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
  const dead = job.attempts >= job.maxAttempts;
  await prisma.job.updateMany({
    where: { id: job.id, leaseOwner: owner },
    data: {
      status: dead ? "DEAD" : "QUEUED",
      leaseUntil: null,
      leaseOwner: "",
      lastError: message,
      runAfter: new Date(now.getTime() + retryDelayMs(job.attempts)),
    },
  });
  return dead ? "DEAD" : "RETRY";
}

/** Wiederanlauf: Jobs mit abgelaufener Lease (Absturz) gehen zurück in die Queue. */
export async function recoverExpired(prisma: Db, now = new Date()): Promise<number> {
  const result = await prisma.job.updateMany({
    where: { status: "RUNNING", leaseUntil: { lt: now } },
    data: { status: "QUEUED", leaseOwner: "", leaseUntil: null, runAfter: now },
  });
  return result.count;
}

export async function extendLease(prisma: Db, job: ClaimedJob, owner: string, ms = 5 * 60_000): Promise<void> {
  await prisma.job.updateMany({ where: { id: job.id, leaseOwner: owner }, data: { leaseUntil: new Date(Date.now() + ms) } });
}
