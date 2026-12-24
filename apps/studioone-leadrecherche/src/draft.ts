// Stufe E: individueller Mailentwurf je qualifiziertem Lead, mit
// automatischer Qualitätskontrolle. Nur belegte Angaben: Firmenname, Ort
// (Zefix), auf der eigenen Website gefundene Leistungsbegriffe, belegte
// Ansprechperson. Promotionen nur, wenn zentral konfiguriert und am Tag gültig
// (die Promotion bis 30.11.2026 ist abgelaufen). Kein Gratis-Monat.
// Der Entwurf wird nie versendet.
import { createHash } from "node:crypto";
import { PRICE_CHF, type Industry } from "./domain.js";
import { foldUmlauts } from "./normalize.js";
import type { Promotion } from "./settings.js";

export interface DraftInput {
  firstName: string;
  lastName: string;
  organisation: string;
  place: string;
  domain: string;
  industry: Industry;
  services: string[];
  /** Gültige Promotion des Tages oder null. */
  promotion?: Promotion | null;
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

/** Wählt 2–3 Ideen, je Unternehmen unterschiedlich, aber reproduzierbar. */
export function pickIdeas(industry: Industry, seed: string, count = 3): string[] {
  const hash = createHash("sha256").update(seed).digest();
  const n = industry.ideas.length;
  const take = Math.min(count, n);
  const start = hash[0] % n;
  return Array.from({ length: take }, (_, k) => industry.ideas[(start + k) % n]);
}

function subjectFor(name: string, services: string[], place: string, seed: string): string {
  const first = services[0] ?? "";
  const variants = [
    `${name}: ${listDe(services.slice(0, 2))} in ${place} sichtbar machen`,
    `Bilder und Filme für ${name} in ${place}`,
    `${first} bei ${name}: so wird Ihre Arbeit sichtbar`,
  ];
  const idx = createHash("sha256").update(`s:${seed}`).digest()[0] % variants.length;
  return variants[idx];
}

export function buildDraft(input: DraftInput): Draft {
  const issues: string[] = [];
  if (!input.services.length) issues.push("Kein belegter Leistungsbezug auf der Website.");
  if (!input.organisation) issues.push("Unternehmen fehlt.");
  const name = shortName(input.organisation);
  const services = listDe(input.services);
  const seed = `${input.organisation}|${input.domain}`;
  const ideas = pickIdeas(input.industry, seed);
  const person = `${input.firstName} ${input.lastName}`.trim();
  const greeting = input.firstName && input.lastName ? `Guten Tag ${person}` : "Guten Tag";
  const subject = subjectFor(name, input.services, input.place, seed);
  const serviceHook = services ? `${services} (belegt auf ${input.domain})` : "";
  const promo = input.promotion ? ["", input.promotion.text] : [];
  const body = [
    greeting,
    "",
    `Auf ${input.domain} stellt die ${input.organisation} ihre Arbeit in den Bereichen ${services} vor. Solche Leistungen lassen sich mit guten Bildern und kurzen Filmen besonders überzeugend zeigen.`,
    "",
    `Für die ${name} in ${input.place} sehen wir zum Beispiel:`,
    ...ideas.map((idea) => `– ${idea.charAt(0).toUpperCase()}${idea.slice(1)}`),
    "",
    `Der Nutzen für Sie: ${input.industry.benefit}`,
    "",
    `Studiojeker produziert seit 1992 Fotografie, Film, 3D und Social-Media-Content aus einer Hand, aus Feldbrunnen bei Solothurn. Mit dem Visibility Abo ab CHF ${PRICE_CHF} pro Monat entsteht daraus ein planbarer, regelmässiger Content-Fluss, ohne dass Ihr Team Zeit in die Umsetzung stecken muss.`,
    ...promo,
    "",
    "Hätten Sie Lust auf ein unverbindliches Gespräch von 20 Minuten? Ich zeige Ihnen gerne, wie das für Ihr Unternehmen aussehen könnte.",
    "",
    "Freundliche Grüsse",
    "Nora Jeker",
    "Studiojeker GmbH | We create visibility",
    "www.studiojeker.ch",
  ].join("\n");
  issues.push(...qualityIssues({ subject, body }, { firstName: input.firstName, lastName: input.lastName, organisation: input.organisation, services: input.services, industry: input.industry, promotion: input.promotion ?? null }));
  return { subject, body, serviceHook, complete: issues.length === 0, issues };
}

export interface QualityEvidence {
  firstName: string;
  lastName: string;
  organisation: string;
  services: string[];
  industry: Industry;
  promotion: Promotion | null;
}

/** Begriffe der Studiojeker-Leistungen (siehe STUDIOJEKER_SERVICES in domain.ts). */
const STUDIOJEKER_SERVICE_TERMS = /fotografie|film|video|3d-visualisierung|animation|ki-gestützte contentproduktion|immobilienkommunikation|arbeitgeberkommunikation|social-media|rundgäng|zeitraffer|packshot/i;

/** Aussagen, die ohne Beleg nicht in einen Entwurf gehören. */
const UNSUPPORTED =
  /marktführer|führende[rn]?\s|nummer\s?1|die besten|einzigartig|preisgekrönt|award|ausgezeichnet als|zertifiziert|\d+\s?%\s|tausende|hunderte von kunden|wie (sie|ihr) wissen|referenzkunde/i;
const PROMISES = /garantiert|garantie|sicher(e|er)? (mehr|umsatz|erfolg)|verdoppel|risikofrei|ohne risiko|in \d+ tagen|sofortige(n|r)? (ergebnis|erfolg)/i;

/**
 * Automatische Qualitätskontrolle eines Entwurfs: Pflichtinhalte, korrekte
 * Anrede, keine unbelegten Aussagen, keine unzulässigen Versprechen, keine
 * abgelaufene Promotion und kein Gratisangebot.
 */
export function qualityIssues(draft: { subject: string; body: string }, ev: QualityEvidence): string[] {
  const issues: string[] = [];
  const { subject, body } = draft;
  const all = `${subject}\n${body}`;
  const firstLine = body.split("\n")[0]?.trim() ?? "";
  const person = `${ev.firstName} ${ev.lastName}`.trim();
  if (ev.firstName && ev.lastName) {
    if (firstLine !== `Guten Tag ${person}`) issues.push("Anrede entspricht nicht der belegten Ansprechperson.");
  } else if (firstLine !== "Guten Tag") {
    issues.push("Anrede nennt eine nicht belegte Person.");
  }
  if (/(sehr geehrte|liebe[r]?)\s/i.test(firstLine)) issues.push("Anrede nicht im vereinbarten Stil.");
  if (!all.includes(shortName(ev.organisation))) issues.push("Kein konkreter Unternehmensbezug.");
  if (!ev.services.length || !ev.services.some((s) => body.includes(s))) issues.push("Kein belegter Leistungsbezug im Text.");
  // Leistungsbehauptungen über das Unternehmen stehen im Betreff und im Einleitungsabsatz; Ideen und Nutzen beschreiben Studiojeker.
  const claimText = `${subject}\n${body.split("\n\n").slice(0, 2).join("\n")}`;
  const named = ev.industry.services.map(([, label]) => label).filter((label) => claimText.includes(label));
  const unproven = named.filter((label) => !ev.services.includes(label));
  if (unproven.length) issues.push(`Nicht belegte Leistungen genannt: ${unproven.join(", ")}.`);
  const ideaLines = body.split("\n").filter((l) => l.startsWith("– "));
  if (ideaLines.length < 2 || ideaLines.length > 3) issues.push("Es braucht zwei bis drei Kommunikationsideen.");
  if (!ideaLines.every((l) => STUDIOJEKER_SERVICE_TERMS.test(l))) issues.push("Eine Idee ist keiner Studiojeker-Leistung zugeordnet.");
  if (!/Der Nutzen für Sie:/.test(body)) issues.push("Konkreter Nutzen fehlt.");
  if (!/Visibility Abo ab CHF 650 pro Monat/.test(body)) issues.push("Visibility Abo ab CHF 650 pro Monat fehlt.");
  if (!/unverbindlich/i.test(body)) issues.push("Unverbindliche Einladung fehlt.");
  if (!/Nora Jeker/.test(body) || !/Studiojeker GmbH/.test(body)) issues.push("Absenderin Nora Jeker, Studiojeker GmbH fehlt.");
  if (/gratis|kostenlos|gratis-monat|probemonat|erster monat (frei|geschenkt)|geschenkt/i.test(all)) issues.push("Gratisangebot im Text.");
  const promoText = ev.promotion?.text ?? "";
  const withoutPromo = promoText ? all.replace(promoText, "") : all;
  if (/promotion|aktion bis|rabatt|30\.\s?11\.|30\.\s?november/i.test(withoutPromo)) issues.push("Abgelaufene oder nicht konfigurierte Promotion im Text.");
  if (UNSUPPORTED.test(all)) issues.push("Unbelegte Aussage im Text.");
  if (PROMISES.test(all)) issues.push("Unzulässiges Versprechen im Text.");
  if (/ß/.test(all)) issues.push("Text enthält ß statt ss.");
  if (subject.length < 20 || subject.length > 140) issues.push("Betreffzeile hat keine sinnvolle Länge.");
  return issues;
}

/** Kurzform für bestehende Aufrufer: Sperren ohne Personenbezug. */
export function draftPolicyIssues(subject: string, body: string): string[] {
  const issues: string[] = [];
  const all = `${subject}\n${body}`;
  if (/promotion|aktion bis|gratis|kostenlos|gratis-monat|30\.\s?11\.|30\.\s?november/i.test(all)) issues.push("Abgelaufene Promotion oder Gratisangebot im Text.");
  if (/ß/.test(all)) issues.push("Text enthält ß statt ss.");
  if (!/CHF 650 pro Monat/.test(body)) issues.push("Visibility Abo ab CHF 650 pro Monat fehlt.");
  if (!/unverbindlich/i.test(body)) issues.push("Unverbindliche Einladung fehlt.");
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
