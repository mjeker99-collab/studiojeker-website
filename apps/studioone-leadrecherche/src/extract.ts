// Stufe D, Teil 1: Kontakte aus offiziellen Unternehmensseiten lesen.
// Es wird nur übernommen, was wörtlich auf der Seite steht. Adressen werden
// nie aus Namensmustern abgeleitet; bekannte Verschleierungen ([at],
// Cloudflare-Schutz) werden nur dekodiert, nicht erraten.
import { EMAIL_PATTERN, foldUmlauts, mailboxKind, normalizeEmail, emailDomain, type MailboxKind } from "./normalize.js";
import { injectionLine } from "./safety.js";

export interface PageInput {
  url: string;
  html: string;
}

export interface ContactCandidate {
  firstName: string;
  lastName: string;
  role: string;
  email: string;
  kind: MailboxKind;
  sourceUrl: string;
  snippet: string;
  /** Rang: tiefer = besser (Marketing vor Geschäftsführung vor übrigen). */
  rank: number;
}

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'",
  "&auml;": "ä", "&ouml;": "ö", "&uuml;": "ü", "&Auml;": "Ä", "&Ouml;": "Ö", "&Uuml;": "Ü", "&szlig;": "ss",
  "&eacute;": "é", "&egrave;": "è", "&agrave;": "à", "&ccedil;": "ç", "&#64;": "@", "&#046;": ".", "&#46;": ".",
};

export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeChar(Number(dec)))
    .replace(/&[a-z]+;|&#\d+;/gi, (m) => ENTITIES[m] ?? m);
}

function safeChar(code: number): string {
  return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
}

/** HTML zu Text mit Zeilenumbrüchen an Blockgrenzen. */
export function pageText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/td|\/tr|\/section|\/article|\/dd|\/dt|hr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Cloudflare «email-protection»: XOR-kodierte Adresse im Seitenquelltext. */
export function decodeCloudflare(hex: string): string {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 4) return "";
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}

export function extractEmails(html: string): string[] {
  const found = new Set<string>();
  const add = (raw: string) => {
    const email = normalizeEmail(decodeURIComponent(raw.replace(/\?.*$/, "")).trim());
    if (EMAIL_PATTERN.test(email)) found.add(email);
  };
  for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) {
    try {
      add(decodeEntities(m[1]));
    } catch {
      /* ungültige Kodierung ignorieren */
    }
  }
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) add(decodeCloudflare(m[1]));
  for (const m of html.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi)) add(decodeCloudflare(m[1]));
  const text = pageText(html);
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) add(m[0]);
  const obfuscated = /([A-Za-z0-9._%+-]+)\s*(?:\[at\]|\(at\)|\{at\}| at |\[ät\]|\(ät\))\s*([A-Za-z0-9-]+(?:\s*(?:\.|\[dot\]|\(dot\)|\[punkt\]|\(punkt\))\s*[A-Za-z0-9-]+)+)/gi;
  for (const m of text.matchAll(obfuscated)) {
    add(`${m[1]}@${m[2].replace(/\s*(?:\[dot\]|\(dot\)|\[punkt\]|\(punkt\))\s*/gi, ".").replace(/\s+/g, "")}`);
  }
  return [...found];
}

const ROLE_PATTERNS: [RegExp, number][] = [
  [/(leiter(?:in)?|head of|verantwortlich(?:e|er)?)\s+(?:marketing|kommunikation|communications?)(?:\s*(?:&|und|\/)\s*(?:kommunikation|marketing|verkauf))?/i, 1],
  [/(marketing|kommunikation)s?\s*(?:leiter(?:in)?|verantwortliche[r]?|manager(?:in)?|fachfrau|fachmann|spezialist(?:in)?|koordinator(?:in)?)/i, 1],
  [/(chief marketing officer|cmo)\b/i, 1],
  [/geschäftsführer(?:in)?|geschäftsleiter(?:in)?|ceo|managing director|direktor(?:in)?/i, 2],
  [/(mit)?inhaber(?:in)?|geschäftsinhaber(?:in)?|firmeninhaber(?:in)?|eigentümer(?:in)?/i, 2],
  [/mitglied der geschäftsleitung|geschäftsleitung|leiter(?:in)? verkauf|verkaufsleiter(?:in)?|leiter(?:in)? vertrieb|head of sales/i, 3],
  [/präsident(?:in)? des verwaltungsrates|verwaltungsratspräsident(?:in)?/i, 3],
];

export function findRole(context: string): { role: string; rank: number } | null {
  let best: { role: string; rank: number } | null = null;
  for (const [pattern, rank] of ROLE_PATTERNS) {
    const m = pattern.exec(context);
    if (m && (!best || rank < best.rank)) best = { role: tidyRole(m[0]), rank };
  }
  return best;
}

function tidyRole(raw: string): string {
  const role = raw.replace(/\s+/g, " ").trim();
  return role.charAt(0).toUpperCase() + role.slice(1);
}

const NAME_WORD = "[A-ZÄÖÜÉÈ][a-zäöüéèàçëï]+(?:-[A-ZÄÖÜ][a-zäöüéèàç]+)?";
// Lookahead erlaubt überlappende Treffer («Team Hans Muster»); Namen enden an Zeilengrenzen.
const NAME_RE = new RegExp(`(?<![\\p{L}])(?=(${NAME_WORD}) (?:([A-Z]\\.) )?(${NAME_WORD}(?: (?:von|van|de|di|da) ${NAME_WORD})?)(?![\\p{L}]))`, "gu");
const NOT_A_NAME = /^(Guten|Herr|Frau|Sehr|Liebe|Kontakt|Telefon|Tel|Fax|Mail|Email|Impressum|Adresse|Geschäftsführer|Geschäftsführerin|Inhaber|Inhaberin|Leiter|Leiterin|Mitglied|Team|Unser|Unsere|Die|Der|Das|Wir|Und|Mehr|Alle|Jetzt|Seit|Für|Bei|Mit|Von|Ihr|Ihre|Marketing|Kommunikation|Verkauf|Verwaltungsrat|Handelsregister|Mehrwertsteuer|Datenschutz|Copyright|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)$/;

interface NameHit {
  first: string;
  last: string;
  index: number;
}

export function namesIn(text: string): NameHit[] {
  const hits: NameHit[] = [];
  for (const m of text.matchAll(NAME_RE)) {
    const first = m[1];
    const last = m[3];
    if (NOT_A_NAME.test(first) || NOT_A_NAME.test(last)) continue;
    hits.push({ first, last, index: m.index ?? 0 });
  }
  return hits;
}

/**
 * Textabschnitt einer Person: ab Zeilenanfang des Namens bis zum nächsten
 * genannten Namen (höchstens 220 Zeichen). Verhindert, dass die Funktion
 * einer Nachbarperson übernommen wird.
 */
export function personContext(text: string, names: NameHit[], hit: NameHit): string {
  const lineStart = text.lastIndexOf("\n", hit.index) + 1;
  const next = names.filter((n) => n.index > hit.index).map((n) => n.index).sort((a, b) => a - b)[0] ?? text.length;
  return text.slice(lineStart, Math.min(next, hit.index + 220));
}

const fold = (v: string) => foldUmlauts(v.toLowerCase()).replace(/[^a-z]/g, "");

/** Passt die lokale Adresse zu einem auf der Seite genannten Namen? */
export function nameMatchesLocal(local: string, first: string, last: string): boolean {
  const parts = local.toLowerCase().split(/[._-]+/).filter(Boolean).map((p) => p.replace(/\d+$/, ""));
  const f = fold(first);
  const l = fold(last);
  const lMain = fold(last.split(/[\s-]/).pop() ?? last);
  const joined = parts.join("");
  if (parts.length >= 2) {
    const [a, b] = [parts[0], parts[parts.length - 1]];
    if ((a === f || (a.length === 1 && f.startsWith(a))) && (b === l || b === lMain)) return true;
    if ((b === f || (b.length === 1 && f.startsWith(b))) && (a === l || a === lMain)) return true;
    return false;
  }
  if (joined === f + l || joined === f[0] + l || joined === f[0] + lMain || joined === f + lMain) return true;
  if (joined === l + f || joined === l + f[0]) return true;
  return false;
}

/**
 * Ordnet jeder zulässigen Adresse der Firmendomain eine namentlich genannte
 * Person und Funktion aus demselben Textabschnitt zu.
 */
export function extractContacts(pages: PageInput[], companyDomain: string): ContactCandidate[] {
  const results = new Map<string, ContactCandidate>();
  for (const page of pages) {
    const text = pageText(page.html)
      .split("\n")
      .filter((line) => !injectionLine(line))
      .join("\n");
    const emails = extractEmails(page.html).filter((email) => emailDomain(email) === companyDomain);
    const names = namesIn(text);
    for (const email of emails) {
      const kind = mailboxKind(email);
      if (kind === "GENERIC") continue;
      const local = email.split("@")[0];
      let person: NameHit | null = null;
      let role: { role: string; rank: number } | null = null;
      if (kind === "PERSONAL") {
        const matching = names.filter((n) => nameMatchesLocal(local, n.first, n.last));
        for (const hit of matching) {
          const context = personContext(text, names, hit);
          const found = findRole(context);
          if (!person || (found && (!role || found.rank < role.rank))) {
            person = hit;
            role = found;
          }
        }
        if (!person) continue; // kein belegter Name: keine Zuordnung erfinden
      } else {
        // marketing@/kommunikation@: Ansprechperson mit Marketing-/Kommunikationsfunktion auf derselben Website
        for (const hit of names) {
          const context = personContext(text, names, hit);
          const found = findRole(context);
          if (found && found.rank === 1) {
            person = hit;
            role = found;
            break;
          }
        }
      }
      const idx = text.toLowerCase().indexOf(email);
      const snippet = (idx >= 0 ? text.slice(Math.max(0, idx - 120), idx + email.length + 40) : text.slice(person ? person.index : 0, (person ? person.index : 0) + 160))
        .replace(/\s+/g, " ")
        .trim();
      const candidate: ContactCandidate = {
        firstName: person?.first ?? "",
        lastName: person?.last ?? "",
        role: role?.role ?? "",
        email,
        kind,
        sourceUrl: page.url,
        snippet,
        rank: role?.rank ?? 9,
      };
      const prior = results.get(email);
      if (!prior || candidate.rank < prior.rank || (!prior.role && candidate.role)) results.set(email, candidate);
    }
  }
  return [...results.values()].sort((a, b) => a.rank - b.rank);
}

const LINK_HINT = /team|kontakt|contact|impressum|ueber|über|about|unternehmen|firma|portrait|portr%C3%A4t|geschaeftsleitung|geschäftsleitung|management|mitarbeit|personen|ansprechpartner|wir|leitung|organisation/i;

/** Relevante Unterseiten derselben Website (Team, Kontakt, Impressum …). */
export function contactLinks(html: string, baseUrl: string, limit = 6): string[] {
  const base = new URL(baseUrl);
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].trim();
    const label = pageText(m[2]);
    if (!LINK_HINT.test(href) && !LINK_HINT.test(label)) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (url.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) continue;
    if (/\.(pdf|jpg|jpeg|png|gif|zip|docx?|xlsx?)$/i.test(url.pathname)) continue;
    url.protocol = "https:";
    url.hash = "";
    const key = url.toString();
    if (!out.includes(key) && key !== base.toString()) out.push(key);
    if (out.length >= limit) break;
  }
  return out;
}

const FR_WORDS = /\b(nous|notre|nos|vous|votre|entreprise|accueil|services|qualité|avec|pour|depuis|équipe|contactez)\b/gi;
const DE_WORDS = /\b(wir|unser|unsere|ihr|ihre|und|mit|für|seit|über|kontakt|team|dienstleistungen)\b/gi;

/**
 * Sprache der Firmenwebsite: zuerst das lang-Attribut, sonst ein einfacher Wortvergleich.
 * Zweisprachige Seiten (Biel/Bienne) mit deutschem Inhalt gelten als deutsch.
 */
export function siteLanguage(html: string): "de" | "fr" | "unknown" {
  const lang = /<html\b[^>]*\blang=["']?([a-z]{2})/i.exec(html)?.[1]?.toLowerCase();
  if (lang === "fr") return "fr";
  const text = pageText(html);
  const fr = text.match(FR_WORDS)?.length ?? 0;
  const de = text.match(DE_WORDS)?.length ?? 0;
  if (lang === "de" && de >= fr) return "de";
  if (fr >= 8 && fr > de * 2) return "fr";
  if (de > 0 || lang === "de") return "de";
  return "unknown";
}

export const FRENCH_HINT = "Website französischsprachig – Entwurf auf Deutsch, Sprache vor Versand prüfen";

export const FRENCH_EXCLUSION = "Ausgeschlossen: französischsprachige Website (Regel vom 24.12.2026)";
