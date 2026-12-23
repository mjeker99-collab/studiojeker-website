// Stufe B: zentrales Dublettenregister. Jeder bekannte Kontakt aus allen
// Tabellenblättern der Masterliste, StudioONE, Bestandskunden und
// Ausschlusslisten erzeugt normalisierte Schlüssel. Eindeutigkeit über
// (kind, value) in PostgreSQL macht die Aufnahme transaktionssicher.
import { Prisma } from "@prisma/client";
import type { Db } from "./db.js";
import { HARD_EXCLUSIONS } from "./domain.js";
import {
  companyVariants,
  emailDomain,
  isFreeMailDomain,
  normalizeEmail,
  normalizePerson,
  normalizeCompany,
} from "./normalize.js";

export type KeyKind = "EMAIL" | "DOMAIN" | "COMPANY" | "PERSON_COMPANY" | "PERSON_DOMAIN";

export interface DedupeKeyInput {
  kind: KeyKind;
  value: string;
}

export interface KnownRecord {
  email?: string;
  organisation?: string;
  person?: string;
  domain?: string;
}

export function keysFor(record: KnownRecord, options: { includeDomain?: boolean } = {}): DedupeKeyInput[] {
  const keys: DedupeKeyInput[] = [];
  const email = normalizeEmail(record.email ?? "");
  const domain = (record.domain || emailDomain(email)).toLowerCase();
  const person = normalizePerson(record.person ?? "");
  if (email.includes("@")) keys.push({ kind: "EMAIL", value: email });
  if ((options.includeDomain ?? true) && domain && !isFreeMailDomain(domain)) keys.push({ kind: "DOMAIN", value: domain });
  for (const variant of companyVariants(record.organisation ?? "")) keys.push({ kind: "COMPANY", value: variant });
  const company = normalizeCompany(record.organisation ?? "");
  if (person && company) keys.push({ kind: "PERSON_COMPANY", value: `${person}|${company}` });
  if (person && domain && !isFreeMailDomain(domain)) keys.push({ kind: "PERSON_DOMAIN", value: `${person}|${domain}` });
  const unique = new Map(keys.map((k) => [`${k.kind}:${k.value}`, k]));
  return [...unique.values()];
}

export interface SheetTab {
  title: string;
  rows: string[][];
}

const EMAIL_HEADER = /e-?mail|mailadresse|empfängeradresse/i;
const ORG_HEADER = /^(organisation|firma|unternehmen|betrieb|kunde)/i;
const PERSON_HEADER = /^(person|name|kontaktperson|ansprechpartner)/i;
const SUBJECT_HEADER = /^betreff/i;
const DRAFT_HEADER = /entwurf/i;
const SOURCE_HEADER = /quellen?-?url/i;

function headerIndex(headers: string[], pattern: RegExp): number {
  return headers.findIndex((header) => pattern.test((header ?? "").trim()));
}

export interface TabRecord extends KnownRecord {
  tab: string;
  row: number;
  missing: string[];
}

/** Liest beliebige Tabellenblätter anhand der Kopfzeile (dynamisch). */
export function recordsFromTab(tab: SheetTab): TabRecord[] {
  const [headers = [], ...rows] = tab.rows;
  const emailIdx = headerIndex(headers, EMAIL_HEADER);
  const orgIdx = headerIndex(headers, ORG_HEADER);
  const personIdx = headerIndex(headers, PERSON_HEADER);
  const subjectIdx = headerIndex(headers, SUBJECT_HEADER);
  const draftIdx = headerIndex(headers, DRAFT_HEADER);
  const sourceIdx = headerIndex(headers, SOURCE_HEADER);
  const out: TabRecord[] = [];
  rows.forEach((row, i) => {
    if (!row.some((cell) => (cell ?? "").trim())) return;
    let email = emailIdx >= 0 ? normalizeEmail(row[emailIdx] ?? "") : "";
    if (!email.includes("@")) email = row.map((c) => normalizeEmail(c ?? "")).find((c) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(c)) ?? "";
    const organisation = orgIdx >= 0 ? (row[orgIdx] ?? "").trim() : "";
    const person = personIdx >= 0 ? (row[personIdx] ?? "").trim() : "";
    if (!email && !organisation && !person) return;
    const missing: string[] = [];
    if (subjectIdx >= 0 && !(row[subjectIdx] ?? "").trim()) missing.push("Betreff");
    if (draftIdx >= 0 && !(row[draftIdx] ?? "").trim()) missing.push("E-Mail-Entwurf");
    if (sourceIdx >= 0 && !(row[sourceIdx] ?? "").trim()) missing.push("Quellen-URL");
    out.push({ tab: tab.title, row: i + 2, email, organisation, person, missing });
  });
  return out;
}

export async function storeKeys(
  prisma: Db,
  records: KnownRecord[],
  origin: string,
  label: string,
  options: { includeDomain?: boolean } = {},
): Promise<number> {
  const data = records.flatMap((record) =>
    keysFor(record, options).map((key) => ({ kind: key.kind, value: key.value, origin, label })),
  );
  let stored = 0;
  for (let i = 0; i < data.length; i += 1000) {
    const result = await prisma.dedupeKey.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true });
    stored += result.count;
  }
  return stored;
}

/** Übernimmt alle Tabellenblätter in das Register und konsolidiert Nachträge. */
export async function syncSheetTabs(prisma: Db, tabs: SheetTab[]): Promise<{ keys: number; records: number; legacyGaps: number }> {
  let keys = 0;
  let records = 0;
  let legacyGaps = 0;
  for (const tab of tabs) {
    const tabRecords = recordsFromTab(tab);
    records += tabRecords.length;
    keys += await storeKeys(prisma, tabRecords, `SHEET:${tab.title}`, `Masterliste, Blatt ${tab.title}`);
    if (tab.title.trim() === "Kontakte") {
      const gaps = tabRecords.filter((r) => r.missing.length);
      for (const gap of gaps) {
        await prisma.legacyGap.upsert({
          where: { marker: `${tab.title}:${gap.row}:${gap.email || gap.person}` },
          create: {
            marker: `${tab.title}:${gap.row}:${gap.email || gap.person}`,
            tab: tab.title,
            rowNumber: gap.row,
            person: gap.person ?? "",
            company: gap.organisation ?? "",
            missing: gap.missing.join(", "),
          },
          update: { missing: gap.missing.join(", "), seenAt: new Date() },
        });
      }
      legacyGaps += gaps.length;
    }
  }
  return { keys, records, legacyGaps };
}

/** Ausschlüsse (u. a. Däster-Schild Stiftung) und Bestandskunden. */
export async function storeExclusions(prisma: Db, organisations: string[], origin: "EXCLUSION" | "CUSTOMER"): Promise<number> {
  const all = origin === "EXCLUSION" ? [...new Set([...HARD_EXCLUSIONS, ...organisations])] : organisations;
  const variants: KnownRecord[] = all.flatMap((name) => [
    { organisation: name },
    { organisation: name.replace(/-/g, " ") },
    { organisation: name.replace(/ä/g, "ae") },
  ]);
  return storeKeys(prisma, variants, origin, origin === "EXCLUSION" ? "Ausschlussliste" : "Bestandskunden");
}

export type DedupeVerdict =
  | { kind: "NEW" }
  | { kind: "DUPLICATE" | "EXCLUDED"; origin: string; label: string; matched: string };

export async function check(prisma: Db, record: KnownRecord, options: { includeDomain?: boolean } = {}): Promise<DedupeVerdict> {
  const keys = keysFor(record, options);
  if (!keys.length) return { kind: "NEW" };
  const hits = await prisma.dedupeKey.findMany({
    where: { OR: keys.map((k) => ({ kind: k.kind, value: k.value })) },
  });
  if (!hits.length) return { kind: "NEW" };
  const excluded = hits.find((h) => h.origin === "EXCLUSION" || h.origin === "CUSTOMER");
  const hit = excluded ?? hits[0];
  return {
    kind: excluded ? "EXCLUDED" : "DUPLICATE",
    origin: hit.origin,
    label: hit.label,
    matched: `${hit.kind}=${hit.value}`,
  };
}

/** Prüft nur Organisation/Domain (vor der Kontaktrecherche). */
export async function checkCompany(prisma: Db, organisation: string, domain = ""): Promise<DedupeVerdict> {
  return check(prisma, { organisation, domain });
}

/**
 * Nimmt einen Lead transaktionssicher auf: Lead und alle Schlüssel werden
 * gemeinsam gespeichert. Hat ein paralleler Worker denselben Kontakt bereits
 * aufgenommen, schlägt die Eindeutigkeit fehl und nichts wird gespeichert.
 */
export async function admitLead(
  prisma: Db,
  lead: Prisma.LeadUncheckedCreateInput,
  record: KnownRecord,
  options: { followUp?: boolean } = {},
): Promise<{ admitted: true; id: string } | { admitted: false; reason: string }> {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const createdLead = await tx.lead.create({ data: lead });
      const keys = keysFor(record);
      const toRow = (key: DedupeKeyInput) => ({ kind: key.kind, value: key.value, origin: "LEAD", label: `Neuer Lead ${lead.day}`, refId: createdLead.id });
      // Weitere Ansprechperson derselben Firma (Freigaberegel): Firma/Domain sind schon belegt,
      // E-Mail und Person bleiben streng eindeutig.
      const shared = options.followUp ? keys.filter((k) => k.kind === "COMPANY" || k.kind === "DOMAIN") : [];
      const strict = keys.filter((k) => !shared.includes(k));
      await tx.dedupeKey.createMany({ data: strict.map(toRow) });
      if (shared.length) await tx.dedupeKey.createMany({ data: shared.map(toRow), skipDuplicates: true });
      return createdLead;
    });
    return { admitted: true, id: created.id };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { admitted: false, reason: "Paralleler Treffer: Kontakt wurde bereits aufgenommen." };
    }
    throw error;
  }
}

/* ------------------------- Unscharfe Übereinstimmung ------------------------- */

function bigrams(value: string): Map<string, number> {
  const s = value.replace(/\s+/g, "");
  const out = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i += 1) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/** Ähnlichkeit zweier normalisierter Firmennamen (0–1): Dice-Bigramme bzw. Wortüberdeckung. */
export function companySimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const x = bigrams(a);
  const y = bigrams(b);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of x) {
    overlap += Math.min(n, y.get(g) ?? 0);
    total += n;
  }
  for (const n of y.values()) total += n;
  const dice = total ? (2 * overlap) / total : 0;
  const ta = new Set(a.split(" ").filter((t) => t.length > 2));
  const tb = new Set(b.split(" ").filter((t) => t.length > 2));
  const shared = [...ta].filter((t) => tb.has(t)).length;
  const cover = Math.min(ta.size, tb.size) ? shared / Math.min(ta.size, tb.size) : 0;
  // Volle Wortüberdeckung (z. B. Filiale «Muster Bau Olten» zu «Muster Bau») zählt stark, aber nie als exakt.
  return Math.max(dice, cover === 1 && shared >= 1 ? 0.9 : cover * 0.85);
}

export interface SimilarMatch {
  value: string;
  label: string;
  origin: string;
  score: number;
}

/**
 * Sucht bekannte Firmen mit ähnlicher Schreibweise. Exakte Treffer behandelt
 * check(); hier geht es um unsichere Fälle, die als Prüffall vorgelegt werden.
 */
export async function similarCompany(prisma: Db, organisation: string, threshold: number): Promise<SimilarMatch | null> {
  const norm = normalizeCompany(organisation);
  const first = norm.split(" ").find((t) => t.length >= 3);
  if (!first) return null;
  const candidates = await prisma.dedupeKey.findMany({
    where: { kind: "COMPANY", value: { startsWith: first.slice(0, 4) } },
    take: 500,
  });
  let best: SimilarMatch | null = null;
  for (const c of candidates) {
    if (!c.value.includes(" ") && norm.includes(" ")) continue; // Kompaktvariante, Vergleich über die Wortform
    const score = companySimilarity(norm, c.value);
    if (score >= threshold && score < 1 && (!best || score > best.score)) best = { value: c.value, label: c.label, origin: c.origin, score: Math.round(score * 100) / 100 };
  }
  return best;
}
