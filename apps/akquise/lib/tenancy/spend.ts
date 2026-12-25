import { db } from "../db";
import { isolatedTestEnvironment } from "../config.mjs";
import { PolicyError } from "../policy-error";
import { multiTenant } from "./context";
import { estimateCost } from "./subscription";

/**
 * Gesamtlimit der KI-Kosten aller Firmen pro Monat. Gilt zusätzlich zu
 * Guthaben und Firmengrenze und unabhängig vom Budget beim Anbieter, weil
 * dessen Budget je nach Konto nur warnt. Ohne gesetztes Limit geht nichts hinaus.
 */
export function platformCap(env = process.env) {
  const cap = Number(env.AI_MONTHLY_CAP_USD || (isolatedTestEnvironment(env) ? 100 : 0));
  return Number.isFinite(cap) && cap > 0 ? cap : 0;
}
export const spendPeriod = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit" }).format(now);

/** Vorsichtige Obergrenze vor dem Aufruf: ganze Eingabe, volle Antwortlänge, alle erlaubten Suchen. */
export function worstTextCost(model: string, body: string) {
  let images = 0;
  const text = body.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, () => (images++, ""));
  const request = JSON.parse(text) as { max_output_tokens?: number; tools?: unknown[]; max_tool_calls?: number };
  const searches = request.tools?.length ? Math.min(request.max_tool_calls ?? 5, 10) : 0;
  return estimateCost(model, {
    input_tokens: Math.ceil(text.length / 2) + images * 5000 + searches * 20000,
    output_tokens: request.max_output_tokens ?? 4096,
    web_search_requests: searches,
  });
}
/** Reserviert atomar in der Datenbank: Gleichzeitige Anfragen können das Limit nicht gemeinsam überziehen. */
export async function holdSpend(usd: number) {
  if (!multiTenant()) return { settle: async () => {} };
  const cap = platformCap();
  const period = spendPeriod();
  const held = usd <= cap + 1e-9
    ? await db.$executeRaw`INSERT INTO "AiSpend" ("period","usd") VALUES (${period}, ${usd})
        ON CONFLICT ("period") DO UPDATE SET "usd" = "AiSpend"."usd" + ${usd}, "updatedAt" = CURRENT_TIMESTAMP
        WHERE "AiSpend"."usd" + ${usd} <= ${cap}`
    : 0;
  if (!held)
    throw new PolicyError("Das Kostenlimit der Plattform für diesen Monat ist erreicht. Es wurde nichts gestartet und kein Guthaben belastet.", 402);
  return {
    /** Ersetzt die Reservierung durch die tatsächlichen Kosten. */
    settle: async (actual: number) => {
      await db.$executeRaw`UPDATE "AiSpend" SET "usd" = GREATEST(0, "usd" + ${actual - usd}), "updatedAt" = CURRENT_TIMESTAMP WHERE "period" = ${period}`;
    },
  };
}
export async function platformSpend() {
  const row = await db.aiSpend.findUnique({ where: { period: spendPeriod() } });
  return { usd: row?.usd ?? 0, capUsd: platformCap() };
}
