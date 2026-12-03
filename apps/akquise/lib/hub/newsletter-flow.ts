import { getNewsletterTemplate, type NewsletterSnapshot } from "./newsletter-template";
import { slotLabels } from "./newsletter-labels";

export type NewsletterStage = "DRAFT" | "READY" | "MAILCHIMP" | "TRASH";

export const stageLabels: Record<NewsletterStage, string> = {
  DRAFT: "Entwurf",
  READY: "Bereit",
  MAILCHIMP: "In Mailchimp",
  TRASH: "Papierkorb",
};

/**
 * One status for users, derived from the stored editorial status.
 * Every new version resets the server approval, so «Bereit» and
 * «In Mailchimp» always refer to the current version only.
 */
export function newsletterStage(content: {
  status: string;
  version: number;
  archivedAt?: string | Date | null;
  mailchimpTransfers?: { version: number; status: string }[];
}): NewsletterStage {
  if (content.archivedAt) return "TRASH";
  if (content.mailchimpTransfers?.some((t) => t.version === content.version && t.status === "DRAFT"))
    return "MAILCHIMP";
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
  const slots = getNewsletterTemplate(input.newsletter.templateId).slots.filter((s) => !s.special);
  const labels = slotLabels(slots);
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
