import { z } from "zod";

/**
 * KI-Guthaben und Schutzgrenzen je Abo. Vorläufige Testwerte (25.12.2026),
 * kein Verkaufsversprechen. Die Plattform-Administration kann alle Werte unter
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
    cost: z.object({ TEXT: count(1000), SERIES: count(1000), RESEARCH: count(1000), IMAGE: count(1000), IMAGE_EDIT: count(1000) }).strict(),
    trial: z.object({ days: z.number().int().min(1).max(90), credits: count(10000), costUsd: z.number().min(0).max(500) }).strict(),
    plans: z.object({ start: plan, business: plan, pro: plan }).strict(),
  })
  .strict();
export type Limits = z.infer<typeof limitsSchema>;
export type CreditUnit = keyof Limits["cost"];
export const unitLabels: Record<CreditUnit, string> = {
  TEXT: "Text",
  SERIES: "Serie",
  RESEARCH: "Recherche",
  IMAGE: "Neues Bild",
  IMAGE_EDIT: "Bild mit Vorlage",
};
/** Einzige Beschreibung der Aktionen; Abo-Seite, Hinweise und Doku verwenden sie. */
export const unitTexts: Record<CreditUnit, string> = {
  TEXT: "Eine Antwort im Gespräch, ein einzelner Beitrag oder eine überarbeitete Mail",
  SERIES: "Mehrere Beiträge oder Mails in einem Auftrag (bis 6 Beiträge oder 10 Mails)",
  RESEARCH: "Eine Website auswerten, mit Quellen",
  IMAGE: "Ein Bild nach Beschreibung",
  IMAGE_EDIT: "Ein vorhandenes Bild bearbeiten oder als Vorlage verwenden",
};
/** Ohne Guthaben: hier arbeitet keine KI. */
export const freeActions = "Mailentwürfe aus der Vorlage, Bearbeiten, Speichern, Planen, Versenden und Herunterladen";
export const defaultLimits: Limits = {
  cost: { TEXT: 1, SERIES: 3, RESEARCH: 8, IMAGE: 4, IMAGE_EDIT: 6 },
  trial: { days: 14, credits: 40, costUsd: 5 },
  plans: {
    start: { credits: 150, perDay: 20, costUsd: 10 },
    business: { credits: 400, perDay: 40, costUsd: 25 },
    pro: { credits: 1000, perDay: 80, costUsd: 60 },
  },
};
