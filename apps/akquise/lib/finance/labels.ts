/** Texte und Listen für Oberfläche, PDF und Export. Ohne Serverabhängigkeit. */
export const categories = [
  "Digitalmarketing", "Social Media", "Fotografie", "Videoproduktion", "Webentwicklung",
  "Architektur und Immobilien", "KI-Content", "Abonnemente", "Arbeitsstunden", "Fremdleistungen",
] as const;
export const unitOptions = ["Stück", "Pauschal", "Stunde", "Tag", "Monat", "Jahr", "Serie", "km"];
export const roleLabels = {
  VIEWER: "Lesen",
  EDITOR: "Bearbeiten",
  MANAGER: "Finanzverantwortung",
} as const;
export const offerLabels = {
  DRAFT: "Entwurf",
  SENT: "Versendet",
  ACCEPTED: "Angenommen",
  REJECTED: "Abgelehnt",
  EXPIRED: "Abgelaufen",
} as const;
export const orderLabels = { OPEN: "In Arbeit", DONE: "Abgeschlossen", CANCELLED: "Storniert" } as const;
export const kindLabels = {
  SINGLE: "Rechnung",
  DEPOSIT: "Akontorechnung",
  PARTIAL: "Teilrechnung",
  CLOSING: "Schlussrechnung",
  CREDIT: "Gutschrift",
} as const;
export const invoiceLabels = {
  DRAFT: "Entwurf",
  OPEN: "Offen",
  PARTIAL: "Teilweise bezahlt",
  OVERDUE: "Überfällig",
  PAID: "Bezahlt",
  VOID: "Storniert",
  CREDIT: "Gutschrift",
} as const;
export const reminderLabels: Record<number, string> = {
  1: "Zahlungserinnerung",
  2: "1. Mahnung",
  3: "2. Mahnung",
};
export const intervalLabels: Record<number, string> = {
  1: "Monatlich",
  3: "Vierteljährlich",
  6: "Halbjährlich",
  12: "Jährlich",
};
export type OfferState = keyof typeof offerLabels;
export type InvoiceState = keyof typeof invoiceLabels;

/** Kalendertage als "JJJJ-MM-TT", in Schweizer Zeit. */
export const today = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(now);
export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
/** Der 31. wird zum letzten Tag kürzerer Monate, gerechnet ab dem Ausgangstag. */
export function addMonths(day: string, months: number) {
  const [y, m, d] = day.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
export const swissDate = (day?: string | null) =>
  day ? day.slice(0, 10).split("-").reverse().join(".") : "–";
