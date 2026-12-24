import { z } from "zod";

/**
 * KI-Guthaben und Schutzgrenzen je Abo. Vorschlag vom 24.12.2026, von Martin
 * noch nicht festgelegt. Die Plattform-Administration kann alle Werte unter
 * «Kundenfirmen» ändern; hier stehen nur die Startwerte. Herleitung und
 * Kosten: docs/ABOS-GUTHABEN.md.
 */
const count = (max: number) => z.number().int().min(0).max(max);
const plan = z
  .object({
    /** Guthaben pro Kalendermonat. */
    credits: count(100000),
    /** Aufträge pro Tag, Schutz vor Endlosschleifen. */
    perDay: z.number().int().min(1).max(1000),
    /** Harte Obergrenze der Anbieterkosten pro Monat, unabhängig vom Guthaben. */
    costUsd: z.number().min(0).max(5000),
  })
  .strict();
export const limitsSchema = z
  .object({
    cost: z.object({ TEXT: count(1000), RESEARCH: count(1000), IMAGE: count(1000) }).strict(),
    trial: z.object({ days: z.number().int().min(1).max(90), credits: count(10000), costUsd: z.number().min(0).max(500) }).strict(),
    plans: z.object({ start: plan, business: plan, pro: plan }).strict(),
  })
  .strict();
export type Limits = z.infer<typeof limitsSchema>;
export type CreditUnit = keyof Limits["cost"];
export const unitLabels: Record<CreditUnit, string> = {
  TEXT: "Text",
  RESEARCH: "Recherche",
  IMAGE: "Bild",
};
export const defaultLimits: Limits = {
  cost: { TEXT: 1, RESEARCH: 8, IMAGE: 4 },
  trial: { days: 14, credits: 40, costUsd: 5 },
  plans: {
    start: { credits: 150, perDay: 20, costUsd: 10 },
    business: { credits: 400, perDay: 40, costUsd: 25 },
    pro: { credits: 1000, perDay: 80, costUsd: 60 },
  },
};
