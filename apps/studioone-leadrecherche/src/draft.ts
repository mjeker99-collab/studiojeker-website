// Stufe E: individueller Mailentwurf je qualifiziertem Lead.
// Nur belegte Angaben: Firmenname, Ort (Zefix), auf der eigenen Website
// gefundene Leistungsbegriffe. Keine Promotion (am 30.11.2026 abgelaufen),
// keine erfundenen Referenzen. Der Entwurf wird nie versendet.
import { PRICE_CHF, type Industry } from "./domain.js";
import { foldUmlauts } from "./normalize.js";

export interface DraftInput {
  firstName: string;
  lastName: string;
  organisation: string;
  place: string;
  domain: string;
  industry: Industry;
  services: string[];
}

export interface Draft {
  subject: string;
  body: string;
  serviceHook: string;
  complete: boolean;
  issues: string[];
}

/** Leistungsbegriffe, die tatsächlich im Text der offiziellen Website stehen. */
export function evidencedServices(industry: Industry, websiteText: string, max = 3): string[] {
  const text = websiteText.toLowerCase();
  const out: string[] = [];
  for (const [pattern, label] of industry.services) {
    if (pattern.test(text) && !out.includes(label)) out.push(label);
    if (out.length >= max) break;
  }
  return out;
}

function listDe(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} und ${items[items.length - 1]}`;
}

/** Firmenname ohne Rechtsform für den Lesefluss. */
export function shortName(organisation: string): string {
  return organisation.replace(/\s+(AG|GmbH|SA|Sàrl|Sagl|Genossenschaft|KlG|KG)$/i, "").trim() || organisation;
}

export function buildDraft(input: DraftInput): Draft {
  const issues: string[] = [];
  if (!input.firstName || !input.lastName) issues.push("Ansprechperson fehlt.");
  if (!input.services.length) issues.push("Kein belegter Leistungsbezug auf der Website.");
  if (!input.organisation) issues.push("Unternehmen fehlt.");
  const name = shortName(input.organisation);
  const services = listDe(input.services);
  const ideas = input.industry.ideas;
  const subject = `${name}: ${services || input.industry.label} in ${input.place} mit Foto, Film und Social Media sichtbar machen`;
  const serviceHook = services ? `${services} (belegt auf ${input.domain})` : "";
  const body = [
    `Guten Tag ${input.firstName} ${input.lastName}`,
    "",
    `Auf ${input.domain} stellt die ${input.organisation} ihre Arbeit in den Bereichen ${services} vor. Genau solche Leistungen lassen sich mit guten Bildern und kurzen Filmen besonders überzeugend zeigen.`,
    "",
    `Für die ${name} in ${input.place} sehen wir zum Beispiel:`,
    `– Foto: ${ideas.foto}`,
    `– Film: ${ideas.film}`,
    `– Produkt: ${ideas.produkt}`,
    `– Social Media: ${ideas.social}`,
    "",
    `Studiojeker produziert Fotografie, Film, Produkt- und Social-Media-Content aus einer Hand, seit über 30 Jahren aus Feldbrunnen bei Solothurn. Mit dem Visibility Abo ab CHF ${PRICE_CHF} pro Monat entsteht daraus ein planbarer, regelmässiger Content-Fluss, ohne dass Ihr Team Zeit in die Umsetzung stecken muss.`,
    "",
    "Hätten Sie Lust auf ein unverbindliches Gespräch von 20 Minuten? Ich zeige Ihnen gerne, wie das für Ihr Unternehmen aussehen könnte.",
    "",
    "Freundliche Grüsse",
    "Nora Jeker",
    "Studiojeker GmbH | We create visibility",
    "www.studiojeker.ch",
  ].join("\n");
  issues.push(...draftPolicyIssues(subject, body));
  return { subject, body, serviceHook, complete: issues.length === 0, issues };
}

/** Sperren für unzulässige Inhalte: abgelaufene Promotion, Gratisangebote, ß. */
export function draftPolicyIssues(subject: string, body: string): string[] {
  const issues: string[] = [];
  const all = `${subject}\n${body}`;
  if (/promotion|aktion bis|gratis|kostenlos|gratis-monat|30\.\s?11\.|30\.\s?november/i.test(all)) issues.push("Abgelaufene Promotion oder Gratisangebot im Text.");
  if (/ß/.test(all)) issues.push("Text enthält ß statt ss.");
  if (!/CHF 650 pro Monat/.test(body)) issues.push("Visibility Abo ab CHF 650 pro Monat fehlt.");
  if (!/unverbindlich/i.test(body)) issues.push("Unverbindliche Einladung fehlt.");
  if (subject.length < 20 || subject.length > 180) issues.push("Betreffzeile hat keine sinnvolle Länge.");
  if (!/Foto/.test(body) || !/Film/.test(body) || !/Produkt/.test(body) || !/Social Media/.test(body)) issues.push("Vorschläge für Foto, Film, Produkt und Social Media unvollständig.");
  return issues;
}

/** Prüft, dass jeder genannte Leistungsbegriff im Quelltext belegt ist. */
export function servicesAreEvidenced(services: string[], industry: Industry, websiteText: string): boolean {
  const text = foldUmlauts(websiteText.toLowerCase());
  return services.every((label) => {
    const entry = industry.services.find(([, l]) => l === label);
    return entry ? entry[0].test(websiteText.toLowerCase()) || entry[0].test(text) : false;
  });
}
