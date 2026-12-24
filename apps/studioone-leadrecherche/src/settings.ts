// Zentral konfigurierbare Einstellungen der Lead Research Engine.
// Gespeichert als eine Zeile in «Setting» (Schlüssel «engine»), in der
// Oberfläche änderbar. Alle Werte werden validiert; nichts davon ist geheim.
import { z } from "zod";
import type { Db } from "./db.js";
import { INDUSTRIES, REGIONS } from "./domain.js";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum im Format JJJJ-MM-TT");

export const promotionSchema = z.object({
  /** Satz, der unverändert in den Mailentwurf übernommen wird. */
  text: z.string().trim().min(10).max(400),
  validFrom: day,
  validUntil: day,
});
export type Promotion = z.infer<typeof promotionSchema>;

export const settingsSchema = z.object({
  dailyTarget: z.number().int().min(1).max(500),
  regions: z.array(z.enum(REGIONS.map((r) => r.key) as [string, ...string[]])).min(1),
  industries: z.array(z.enum(INDUSTRIES.map((i) => i.key) as [string, ...string[]])).min(1),
  /** Kostenlimiten in CHF. Bei Erreichen pausiert der Lauf kontrolliert. */
  costLimitDayChf: z.number().min(0).max(10_000),
  costLimitMonthChf: z.number().min(0).max(100_000),
  /** Ansprechpersonen je Unternehmen, die als neue Leads aufgenommen werden (Freigaberegel). */
  maxContactsPerCompany: z.number().int().min(1).max(3),
  /** Planungswert des Recherchetrichters: Unternehmen je erwartetem Lead. */
  companiesPerLead: z.number().min(1).max(30),
  /** Ab dieser Ähnlichkeit (0–1) entsteht bei unsicherer Firmenübereinstimmung ein Prüffall. */
  reviewThreshold: z.number().min(0.5).max(0.99),
  /** Startstunde des täglichen Laufs, Europe/Zurich. */
  dailyHour: z.number().int().min(0).max(23),
  promotions: z.array(promotionSchema).max(10),
});
export type EngineSettings = z.infer<typeof settingsSchema>;

/** Die am 30.11.2026 abgelaufene Promotion bleibt dokumentiert, wird aber nie mehr verwendet. */
export const DEFAULT_SETTINGS: EngineSettings = {
  dailyTarget: 100,
  regions: REGIONS.map((r) => r.key),
  industries: INDUSTRIES.map((i) => i.key),
  costLimitDayChf: 5,
  costLimitMonthChf: 100,
  maxContactsPerCompany: 1,
  companiesPerLead: 5,
  reviewThreshold: 0.8,
  dailyHour: 8,
  promotions: [],
};

export async function loadSettings(prisma: Db): Promise<EngineSettings> {
  const row = await prisma.setting.findUnique({ where: { key: "engine" } });
  if (!row) return { ...DEFAULT_SETTINGS };
  const merged = { ...DEFAULT_SETTINGS, ...(row.value as Record<string, unknown>) };
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(prisma: Db, input: unknown): Promise<{ ok: true; settings: EngineSettings } | { ok: false; error: string }> {
  const current = await loadSettings(prisma);
  const parsed = settingsSchema.safeParse({ ...current, ...(input as Record<string, unknown>) });
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  for (const promo of parsed.data.promotions) {
    if (promo.validUntil < promo.validFrom) return { ok: false, error: "Promotion: Enddatum liegt vor dem Startdatum." };
  }
  await prisma.setting.upsert({ where: { key: "engine" }, create: { key: "engine", value: parsed.data }, update: { value: parsed.data } });
  return { ok: true, settings: parsed.data };
}

/** Gültige Promotion für einen Kalendertag oder null. Abgelaufene werden nie verwendet. */
export function activePromotion(promotions: Promotion[], onDay: string): Promotion | null {
  return promotions.find((p) => p.validFrom <= onDay && onDay <= p.validUntil) ?? null;
}

/**
 * Kontingente je Branche aus Tagesziel und Standardanteilen der gewählten
 * Branchen (Summe = Tagesziel, Rundungsrest an die grössten Anteile).
 */
export function quotasFor(settings: Pick<EngineSettings, "dailyTarget" | "industries">): Record<string, number> {
  const chosen = INDUSTRIES.filter((i) => settings.industries.includes(i.key));
  const weight = chosen.reduce((s, i) => s + i.quota, 0) || 1;
  const quotas: Record<string, number> = {};
  let given = 0;
  for (const i of chosen) {
    quotas[i.key] = Math.floor((settings.dailyTarget * i.quota) / weight);
    given += quotas[i.key];
  }
  const order = [...chosen].sort((a, b) => b.quota - a.quota);
  for (let k = 0; given < settings.dailyTarget; k += 1, given += 1) quotas[order[k % order.length].key] += 1;
  return quotas;
}
