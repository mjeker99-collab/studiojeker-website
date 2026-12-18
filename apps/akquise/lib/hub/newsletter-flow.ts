import { getNewsletterTemplate, hiddenKeys, type NewsletterSnapshot } from "./newsletter-template";
import { slotLabels } from "./newsletter-labels";

export type NewsletterStage = "DRAFT" | "READY" | "MAILCHIMP" | "SCHEDULED" | "SENT" | "UNCLEAR" | "TRASH";

export const stageLabels: Record<NewsletterStage, string> = {
  DRAFT: "Entwurf",
  READY: "Bereit",
  MAILCHIMP: "In Mailchimp",
  SCHEDULED: "Geplant",
  SENT: "Versendet",
  UNCLEAR: "Status unklar",
  TRASH: "Papierkorb",
};

/**
 * One status for users, derived from the stored editorial status and the
 * Mailchimp transfers. Every new version resets the server approval, so
 * «Bereit» and «In Mailchimp» always refer to the current version only.
 * A sent newsletter stays «Versendet».
 */
export function newsletterStage(content: {
  status: string;
  version: number;
  archivedAt?: string | Date | null;
  mailchimpTransfers?: { version: number; status: string }[];
}): NewsletterStage {
  if (content.archivedAt) return "TRASH";
  const transfers = content.mailchimpTransfers || [];
  if (transfers.some((t) => t.status === "SENT")) return "SENT";
  // A planned send stays visible even if someone edits afterwards.
  if (transfers.some((t) => t.status === "SCHEDULED")) return "SCHEDULED";
  const current = transfers.find((t) => t.version === content.version);
  if (current?.status === "SENDING") return "UNCLEAR";
  if (current?.status === "DRAFT") return "MAILCHIMP";
  if (content.status === "APPROVED" || content.status === "DONE") return "READY";
  return "DRAFT";
}

export type NewsletterCheck = { label: string; ok: boolean; fields?: string[] };

const placeholder = /(\[\s*(?:platzhalter|todo|link einsetzen|bild einsetzen)\s*\]|\bLorem ipsum\b)/i;

function httpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Automatic completeness check shown in step «Prüfen». */
export function newsletterChecks(input: {
  subject: string;
  preheader: string;
  body: string;
  newsletter?: NewsletterSnapshot;
}): NewsletterCheck[] {
  const checks: NewsletterCheck[] = [
    { label: "Betreff ausgefüllt", ok: !!input.subject.trim() && input.subject.length <= 150 },
    { label: "Vorschautext ausgefüllt", ok: !!input.preheader.trim() && input.preheader.length <= 250 },
  ];
  if (!input.newsletter) {
    checks.push(
      { label: "Inhalt ausgefüllt", ok: !!input.body.trim() },
      { label: "Keine Platzhalter im Text", ok: !placeholder.test(input.body) },
    );
    return checks;
  }
  const all = getNewsletterTemplate(input.newsletter.templateId).slots.filter((s) => !s.special);
  const labels = slotLabels(all);
  const hidden = hiddenKeys(input.newsletter);
  const slots = all.filter((s) => !hidden.has(s.key));
  const fields = input.newsletter.fields;
  const empty = slots.filter((s) => !fields[s.key]?.trim());
  const invalid = slots.filter((s) => (s.kind === "image" || s.kind === "link") && !httpsUrl(fields[s.key] || ""));
  const placeholders = slots.filter((s) => s.kind === "text" && placeholder.test(fields[s.key] || ""));
  checks.push(
    { label: "Alle Bausteine ausgefüllt", ok: !empty.length, fields: empty.map((s) => labels[s.key]) },
    { label: "Bilder und Links haben gültige Adressen (https://…)", ok: !invalid.length, fields: invalid.map((s) => labels[s.key]) },
    { label: "Keine Platzhalter im Text", ok: !placeholders.length, fields: placeholders.map((s) => labels[s.key]) },
  );
  return checks;
}

const ZONE = "Europe/Zurich";

export function zurichParts(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Swiss local date and time → exact UTC instant (handles summer time). */
export function zurichToUtc(date: string, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  if (![y, m, d, h, min].every(Number.isFinite)) return null;
  const target = Date.UTC(y, m - 1, d, h, min);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const shown = zurichParts(new Date(guess));
    const [sy, sm, sd] = shown.date.split("-").map(Number);
    const [sh, smin] = shown.time.split(":").map(Number);
    guess += target - Date.UTC(sy, sm - 1, sd, sh, smin);
  }
  return new Date(guess);
}

export const formatZurich = (value: string | Date) =>
  new Date(value).toLocaleString("de-CH", {
    timeZone: ZONE, weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  }) + " Uhr";

/** Quarter-hour slot, 15 minutes to 365 days ahead. Mailchimp only accepts quarter hours. */
export function validScheduleTime(value: string, now = new Date()) {
  const time = new Date(value);
  if (!value || Number.isNaN(time.getTime())) return null;
  if (time.getUTCSeconds() || time.getUTCMilliseconds() || time.getUTCMinutes() % 15) return null;
  const ahead = time.getTime() - now.getTime();
  if (ahead < 15 * 60_000 || ahead > 365 * 24 * 3600_000) return null;
  return time;
}
