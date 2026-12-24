// Normalisierung für den Dublettenabgleich. Übernommen aus V1
// (apps/akquise/lib/lead-research/normalize.ts) und um Namensvarianten ergänzt.

const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "bluewin.ch", "gmx.ch", "gmx.net", "gmx.com", "hotmail.com",
  "hotmail.ch", "outlook.com", "live.com", "icloud.com", "me.com", "yahoo.com", "yahoo.de",
  "sunrise.ch", "hispeed.ch", "swissonline.ch", "protonmail.com", "proton.me", "web.de",
]);

const LEGAL_FORM =
  /\b(ag|gmbh|sarl|sàrl|sagl|sa|kg|kmg|se|genossenschaft|einzelfirma|holding|in liquidation|i\.\s?l\.)\b/gi;

export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").trim().toLowerCase();
}

export function emailDomain(email: string): string {
  const normalized = normalizeEmail(email);
  const at = normalized.lastIndexOf("@");
  return at >= 0 ? registrableDomain(normalized.slice(at + 1)) : "";
}

export function isFreeMailDomain(domain: string): boolean {
  return FREE_MAIL.has(domain.toLowerCase());
}

/** Registrierbare Domain (vereinfachte Regel für .ch/.com/.swiss usw.). */
export function registrableDomain(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const twoLevel = /^(co|com|org|net|ac|gov)\.[a-z]{2}$/;
  const lastTwo = parts.slice(-2).join(".");
  return twoLevel.test(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function domainOf(url: string): string {
  const host = hostOf(url);
  return host ? registrableDomain(host) : "";
}

/** Umlaute für Domainvarianten und Vergleiche. */
export function foldUmlauts(value: string): string {
  return value
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue")
    .replace(/[éèê]/g, "e").replace(/[àâ]/g, "a").replace(/[ç]/g, "c").replace(/[ôò]/g, "o").replace(/[îï]/g, "i");
}

export function normalizeCompany(value: string): string {
  return foldUmlauts(
    value
      .normalize("NFKC")
      .toLocaleLowerCase("de-CH")
      .replace(/&/g, " und ")
      .replace(/\+/g, " und ")
      .replace(LEGAL_FORM, " "),
  )
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Namensvarianten: ohne Rechtsform, ohne Bindestriche, ohne «und». */
export function companyVariants(value: string): string[] {
  const base = normalizeCompany(value);
  if (!base) return [];
  const variants = new Set([base, base.replace(/ und /g, " "), base.replace(/\s+/g, "")]);
  return [...variants].filter((v) => v.length >= 3);
}

export function normalizePerson(value: string): string {
  return foldUmlauts(
    value
      .normalize("NFKC")
      .toLocaleLowerCase("de-CH")
      .replace(/^(frau|herr|dr\.?|prof\.?)\s+/g, ""),
  )
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function personCompanyKey(person: string, company: string): string {
  return `${normalizePerson(person)}|${normalizeCompany(company)}`;
}

/** Verhindert Formel-Injektion in Sheets/XLSX. */
export function spreadsheetLiteral(value: string): string {
  const flat = value.replace(/\t/g, " ").replace(/\r/g, "");
  return /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
}

const INFO_LOCAL =
  /^(info|infos|admin|office|kontakt|contact|mail|mailbox|postfach|sekretariat|support|service|sales|verkauf|team|hello|hallo|welcome|direktion|empfang|reception|buchhaltung|rechnung|rechnungen|invoice|accounting|finanz|hr|personal|jobs|job|bewerbung|karriere|career|lehrstellen|noreply|no-reply|webmaster|marketing-info|order|bestellung|shop|offerte|anfrage|auftrag|zentrale|administration|verwaltung|dispo|disposition|technik|werkstatt|lager|einkauf|kundendienst|helpdesk|it|datenschutz|privacy|media|presse|news|newsletter)(?:[.+_-]|\d|$)/i;
const TEAM_LOCAL = /^(marketing|kommunikation)(?:[.+_-][^@]*)?$/i;

export type MailboxKind = "PERSONAL" | "TEAM" | "GENERIC";

/** marketing@ und kommunikation@ sind zulässig, info@ und Sammeladressen nie. */
export function mailboxKind(email: string): MailboxKind {
  const local = normalizeEmail(email).split("@")[0] ?? "";
  if (TEAM_LOCAL.test(local)) return "TEAM";
  if (INFO_LOCAL.test(local)) return "GENERIC";
  return "PERSONAL";
}

export const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
