import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../db";
import { PolicyError } from "../policy-error";
import { features, getPlan, planFeatures, plans, type FeatureKey } from "../product/config";
import { type CreditUnit, unitLabels } from "../product/limits";
import { currentTenant, isOperator, multiTenant, type Tenant } from "./context";

type Tx = Prisma.TransactionClient;
type Reader = Pick<Tx, "studioJob" | "creditGrant">;

/** Kundenfirmen haben ein Abo. Die Betreiberin arbeitet wie bisher ohne Guthaben. */
export const metered = () => multiTenant() && !isOperator();

// ---- Abo-Stand und Rechte ----

export function subscriptionProblem(tenant: Tenant, now = new Date()): string | null {
  if (!tenant.confirmed)
    return "Bitte bestätige zuerst deine E-Mail-Adresse. Den Link dazu hast du per Mail erhalten.";
  const { state, trialEndsAt, endsAt } = tenant.subscription;
  if (state === "TRIAL" && (!trialEndsAt || trialEndsAt <= now))
    return "Dein Testzeitraum ist abgelaufen. Deine Daten bleiben erhalten. Wähle unter «Firma und Konto» ein Abo.";
  if (state === "CANCELED" && (!endsAt || endsAt <= now))
    return "Dein Abo ist beendet. Du kannst deine Daten weiterhin ansehen.";
  return null;
}
export const tenantFeatures = (tenant: Tenant): FeatureKey[] => planFeatures(getPlan(tenant.plan));
export function assertFeature(feature: FeatureKey) {
  if (!metered()) return;
  const tenant = currentTenant()!;
  if (tenantFeatures(tenant).includes(feature)) return;
  const from = plans.find((plan) => planFeatures(plan).includes(feature));
  throw new PolicyError(
    `${features[feature].label} ist im Abo ${getPlan(tenant.plan).name} nicht enthalten${from ? `, sondern ab ${from.name}` : ""}.`,
    403,
  );
}

/** Gebaut für Studiojeker, aber noch nicht für Kundenfirmen. */
export function assertBuiltForCustomers(label: string) {
  if (metered()) throw new PolicyError(`${label}: für Kundenfirmen noch nicht verfügbar. Es wurde kein Guthaben belastet.`, 403);
}

// ---- Guthaben ----

/** Erster Tag des laufenden Monats um 00:00 in Zürich, unabhängig von der Serverzeit. */
export function monthStart(now = new Date()) {
  const zurich = (d: Date) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Zurich", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23",
      }).formatToParts(d).map((p) => [p.type, Number(p.value)]),
    );
  const { year, month } = zurich(now);
  const utc = Date.UTC(year, month - 1, 1);
  // Zürich liegt eine oder zwei Stunden vor UTC.
  const start = [1, 2].map((h) => new Date(utc - h * 3600000)).find((d) => zurich(d).hour === 0);
  return start ?? new Date(utc);
}
/** Nicht belastet: fehlgeschlagen, abgebrochen oder mit unklarem Ausgang. */
const free = ["FAILED", "CANCELLED", "UNKNOWN"];
export async function creditUsage(reader: Reader = db) {
  const since = { gte: monthStart() };
  const [charged, cost, unclear, grants, failed] = await Promise.all([
    reader.studioJob.groupBy({
      by: ["creditUnit"],
      where: { createdAt: since, status: { notIn: free } },
      _sum: { credits: true },
      _count: true,
    }),
    // Anbieterkosten zählen auch dann, wenn der Kunde nichts bezahlt.
    reader.studioJob.aggregate({ where: { createdAt: since }, _sum: { costUsd: true } }),
    reader.studioJob.aggregate({
      where: { createdAt: since, costUsd: 0, status: { in: ["QUEUED", "RUNNING", "UNKNOWN"] } },
      _sum: { reserveUsd: true },
    }),
    reader.creditGrant.aggregate({ where: { createdAt: since }, _sum: { credits: true } }),
    reader.studioJob.count({ where: { createdAt: since, status: { in: free }, credits: { gt: 0 } } }),
  ]);
  const units = charged
    .filter((row) => row.creditUnit && row._sum.credits)
    .map((row) => ({
      label: unitLabels[row.creditUnit as CreditUnit] ?? "Weitere",
      jobs: row._count,
      credits: row._sum.credits ?? 0,
    }));
  return {
    units,
    used: units.reduce((sum, u) => sum + u.credits, 0),
    extra: grants._sum.credits ?? 0,
    failed,
    costUsd: (cost._sum.costUsd ?? 0) + (unclear._sum.reserveUsd ?? 0),
  };
}
export function allowance(tenant: Tenant) {
  const plan = tenant.limits.plans[getPlan(tenant.plan).id];
  // Vor der Freischaltung gilt nur das kleinere Testguthaben.
  return tenant.subscription.state === "TRIAL"
    ? { ...plan, credits: Math.min(plan.credits, tenant.limits.trial.credits), costUsd: tenant.limits.trial.costUsd }
    : plan;
}
export async function creditSummary() {
  if (!metered()) return null;
  const tenant = currentTenant()!;
  const usage = await creditUsage();
  const included = allowance(tenant).credits;
  const total = included + usage.extra;
  return {
    included,
    extra: usage.extra,
    total,
    used: usage.used,
    left: Math.max(0, total - usage.used),
    units: usage.units,
    failed: usage.failed,
    cost: tenant.limits.cost,
    renewsAt: nextMonth(),
    simulated: process.env.AI_TEXT_PROVIDER === "simulated",
  };
}
export const nextMonth = (now = new Date()) =>
  monthStart(new Date(monthStart(now).getTime() + 32 * 86400000));

/**
 * Vor dem Anlegen eines KI-Auftrags, innerhalb derselben Transaktion und nach
 * der Firmensperre «studio-jobs». So können zwei gleichzeitige Aufträge das
 * Guthaben nicht überziehen. Liefert die Werte für den neuen Auftrag.
 */
export async function reserveCredits(tx: Tx, unit: CreditUnit, reserveUsd: number) {
  if (!metered()) return {};
  const tenant = currentTenant()!;
  const problem = subscriptionProblem(tenant);
  if (problem) throw new PolicyError(problem, 402);
  if (unit === "IMAGE" || unit === "IMAGE_EDIT") assertFeature("images");
  const credits = tenant.limits.cost[unit];
  const limit = allowance(tenant);
  const usage = await creditUsage(tx);
  const left = limit.credits + usage.extra - usage.used;
  if (credits > left)
    throw new PolicyError(
      `Dein KI-Guthaben reicht nicht: «${unitLabels[unit]}» kostet ${credits}, verfügbar sind ${Math.max(0, left)}. Neues Guthaben gibt es am ${nextMonth().toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" })}.`,
      402,
    );
  if (usage.costUsd + reserveUsd > limit.costUsd + 1e-9)
    throw new PolicyError(
      "Die Kostengrenze deiner Firma für diesen Monat ist erreicht. Bitte melde dich beim Support.",
      402,
    );
  return { credits, creditUnit: unit };
}
/** Letzte Kontrolle direkt vor dem Anbieter: ohne laufenden, belasteten Auftrag geht nichts hinaus. */
export async function assertChargedJob() {
  if (!metered()) return;
  if (!(await db.studioJob.count({ where: { status: "RUNNING", creditUnit: { not: null } } })))
    throw new PolicyError("KI-Anfrage ohne gebuchten Auftrag verweigert.", 403);
}
/** Pro Firma läuft höchstens ein Auftrag; ihm gehören die Kosten dieser Anfrage. */
export async function recordCost(model: string, usage: unknown) {
  if (!multiTenant()) return;
  await db.studioJob.updateMany({ where: { status: "RUNNING" }, data: { costUsd: estimateCost(model, usage) } });
}
/** USD pro Million Tokens, Stand 25.12.2026. Unbekannte Modelle rechnen mit dem höchsten Satz. */
const prices: [RegExp, number, number][] = [
  [/sonnet-5|simuliert/, 2, 10],
  [/sonnet/, 3, 15],
  [/haiku-5/, 0.5, 2.5],
  [/gpt-4\.1-mini/, 0.4, 1.6],
];
export function estimateCost(model: string, raw: unknown) {
  const usage = (raw ?? {}) as Record<string, unknown>;
  if (/image/.test(model)) {
    // GPT Image 2.6: Text hinein 5, Bild hinein 8, Bild heraus 30. Ohne Zählung vorsichtig geschätzt.
    if (typeof usage.output_tokens !== "number") return usage.simulated ? 0.05 : 0.15;
    const details = (usage.input_tokens_details ?? {}) as { text_tokens?: number; image_tokens?: number };
    const image = details.image_tokens ?? Number(usage.input_tokens ?? 0);
    return (image * 8 + (details.text_tokens ?? 0) * 5 + usage.output_tokens * 30) / 1e6;
  }
  const n = (key: string) => (typeof usage[key] === "number" ? (usage[key] as number) : 0);
  const [, input, output] = prices.find(([pattern]) => pattern.test(model)) ?? [/./, 5, 25];
  const tokens = n("input_tokens") + n("cache_creation_input_tokens") * 1.25 + n("cache_read_input_tokens") * 0.1;
  return (tokens * input + n("output_tokens") * output) / 1e6 + n("web_search_requests") * 0.01;
}

// ---- Wünsche der Firma. Ohne Zahlungsanbindung bestätigt die Plattform-Administration. ----

export const planRequestInput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("PLAN"), plan: z.enum(["start", "business", "pro"]) }).strict(),
  z.object({ type: z.literal("CANCEL") }).strict(),
  z.object({ type: z.literal("WITHDRAW") }).strict(),
]);
export type PlanRequest = { type: "PLAN" | "CANCEL"; plan?: string; at: string };
