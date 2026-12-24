// Die mehrstufige Recherche-Pipeline (Stufen A–E) und ihre Job-Handler.
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { Db } from "./db.js";
import { PoliteHttp } from "./http.js";
import {
  CONTACT_STATUS,
  INDUSTRIES,
  REGIONS,
  classifyIndustry,
  CLASSIFIER_VERSION,
  industryByKey,
  redistributeQuotas,
  regionByKey,
  type Region,
} from "./domain.js";
import { activePromotion, loadSettings, quotasFor, type EngineSettings } from "./settings.js";
import { fetchZefixPage, ZEFIX_ATTRIBUTION, ZEFIX_FILTER_VERSION } from "./sources/zefix.js";
import { findWebsite, safeGet } from "./sources/website.js";
import { contactLinks, extractContacts, FRENCH_EXCLUSION, FRENCH_HINT, pageText, siteLanguage, type PageInput } from "./extract.js";
import { admitLead, check, checkCompany, keysFor, similarCompany, storeExclusions, syncSheetTabs } from "./dedupe.js";
import { buildDraft, evidencedServices } from "./draft.js";
import { enqueue, type ClaimedJob } from "./queue.js";
import { SheetsFailure, headerMap, markerOf, rowFor, type SheetsGateway } from "./sheets.js";
import { leadSheetValues } from "./export.js";
import { normalizeCompany } from "./normalize.js";
import type { Lead } from "@prisma/client";

export interface PipelineConfig {
  poolTarget: number;
  /** Erwartete Firmen je verifiziertem Lead; steuert, wie viele Firmen eingeplant werden. */
  companiesPerLead: number;
  maxRequestsPerDay: number;
  sheetBlockSize: number;
  sheetsTab: string;
  exclusions: string[];
  customers: string[];
  /** Firmenrecherche erst nach vollständigem Abgleich mit der Masterliste. */
  requireMaster: boolean;
}

export function pipelineConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PipelineConfig {
  const num = (name: string, fallback: number) => {
    const v = Number(env[name]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const list = (name: string) => (env[name] ?? "").split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  return {
    poolTarget: num("LEAD_POOL_TARGET", 20000),
    companiesPerLead: num("LEAD_COMPANIES_PER_LEAD", 8),
    maxRequestsPerDay: num("LEAD_MAX_REQUESTS_PER_DAY", 40000),
    sheetBlockSize: num("LEAD_SHEET_BLOCK_SIZE", 20),
    sheetsTab: env.LEAD_SHEET_TAB || "Kontakte",
    exclusions: list("LEAD_EXCLUSIONS"),
    customers: list("LEAD_CUSTOMERS"),
    requireMaster: env.LEAD_REQUIRE_MASTER ? env.LEAD_REQUIRE_MASTER === "true" : Boolean(env.LEAD_SHEET_ID || env.GOOGLE_SHEET_ID),
  };
}

export interface PipelineContext {
  prisma: Db;
  http: PoliteHttp;
  /** Lesezugriff auf die Masterliste (Dublettenabgleich). */
  sheets: SheetsGateway | null;
  /** Schreibziel; ohne Angabe die Masterliste selbst. In der Testumgebung ein Test-Sheet. */
  sheetsTarget?: SheetsGateway | null;
  config: PipelineConfig;
  now?: () => Date;
}

export async function logEvent(ctx: PipelineContext, day: string, level: "INFO" | "WARN" | "ERROR", code: string, message: string, companyId = ""): Promise<void> {
  await ctx.prisma.runEvent.create({ data: { day, level, code, message: message.slice(0, 1000), companyId } });
  if (process.env.LEAD_LOG_EVENTS === "true" && (level !== "INFO" || !code.startsWith("COMPANY_"))) {
    console.log(`[event] ${day} ${level} ${code}: ${message.slice(0, 300)}`);
  }
}

const CANTONS: Region["canton"][] = ["SO", "BE", "AG"];

/* ------------------------------ Stufe A ------------------------------ */

export async function inScopePoolSize(prisma: Db): Promise<number> {
  return prisma.company.count({ where: { industryKey: { not: "" } } });
}

export async function handlePoolPage(ctx: PipelineContext, job: ClaimedJob): Promise<void> {
  const canton = job.payload.canton as Region["canton"];
  const below = (job.payload.below as number | null) ?? null;
  const page = await fetchZefixPage(ctx.http, canton, below, 500);
  let added = 0;
  const data = page.entries.map((entry) => {
    const industry = classifyIndustry(`${entry.name} ${entry.purpose}`);
    return {
      sourceKey: `zefix:${entry.ehraId}`,
      source: "ZEFIX",
      sourceUrl: entry.sourceUrl,
      uid: entry.uid,
      name: entry.name,
      nameNorm: normalizeCompany(entry.name),
      legalForm: entry.legalForm,
      street: entry.street,
      zip: entry.zip,
      locality: entry.locality,
      regionKey: entry.region.key,
      industryKey: industry?.key ?? "",
      purpose: entry.purpose.slice(0, 2000),
      status: industry ? "POOL" : "OUT_OF_SCOPE",
      statusReason: industry ? "" : "Branche aus Zefix-Zweck nicht zuordenbar.",
    };
  });
  if (data.length) added = (await ctx.prisma.company.createMany({ data, skipDuplicates: true })).count;
  await ctx.prisma.sourceState.upsert({
    where: { source: `zefix:${canton}` },
    create: { source: `zefix:${canton}`, cursor: { below: page.nextBelow, filterVersion: ZEFIX_FILTER_VERSION }, requests: 1, lastRequestAt: new Date(), exhausted: page.exhausted },
    update: { cursor: { below: page.nextBelow, filterVersion: ZEFIX_FILTER_VERSION }, requests: { increment: 1 }, lastRequestAt: new Date(), exhausted: page.exhausted, lastError: "" },
  });
  await logEvent(ctx, job.day, "INFO", "POOL_PAGE", `Zefix ${canton}: ${page.entries.length} Firmen gelesen, ${added} neu im Vorrat, ${page.skipped} übersprungen (Holding/Liquidation/ausserhalb). ${ZEFIX_ATTRIBUTION}.`);
  const pool = await inScopePoolSize(ctx.prisma);
  if (!page.exhausted && page.nextBelow !== null && pool < ctx.config.poolTarget) {
    await enqueue(ctx.prisma, { key: `pool:${canton}:v${ZEFIX_FILTER_VERSION}:${page.nextBelow}`, type: "POOL_PAGE", day: job.day, payload: { canton, below: page.nextBelow } });
  }
}

/* ------------------------------ Stufe B (Register) ------------------------------ */

export async function handleDedupeSync(ctx: PipelineContext, job: ClaimedJob): Promise<void> {
  await storeExclusions(ctx.prisma, ctx.config.exclusions, "EXCLUSION");
  if (ctx.config.customers.length) await storeExclusions(ctx.prisma, ctx.config.customers, "CUSTOMER");
  if (!ctx.sheets) {
    await logEvent(ctx, job.day, "WARN", "SHEETS_CONFIG", "Masterliste nicht verbunden (Service-Konto fehlt). Abgleich nur gegen StudioONE-Register und Ausschlussliste. Neue Leads werden trotzdem nur nach diesem Abgleich gezählt.");
    await setCheckpoint(ctx.prisma, job.day, { masterSynced: false, masterBlocker: "Service-Konto für Google Sheets fehlt." });
    return;
  }
  const meta = await ctx.sheets.meta();
  const tabs = [];
  for (const tab of meta.tabs) tabs.push({ title: tab.title, rows: await ctx.sheets.readTab(tab.title) });
  const result = await syncSheetTabs(ctx.prisma, tabs);
  await setCheckpoint(ctx.prisma, job.day, { masterSynced: true, masterTabs: tabs.length, masterRecords: result.records, legacyGaps: result.legacyGaps });
  await logEvent(ctx, job.day, "INFO", "DEDUPE_SYNC", `Masterliste «${meta.title}»: ${tabs.length} Blätter, ${result.records} bekannte Datensätze, ${result.legacyGaps} historische Nachträge mit Lücken.`);
}

/* ------------------------------ Stufen C–E ------------------------------ */

function researchId(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 16);
}

export async function handleResearchCompany(ctx: PipelineContext, job: ClaimedJob): Promise<void> {
  const prisma = ctx.prisma;
  const now = ctx.now?.() ?? new Date();
  const company = await prisma.company.findUnique({ where: { id: String(job.payload.companyId) } });
  if (!company) return;
  const history: { at: string; step: string }[] = [];
  const step = (text: string) => history.push({ at: new Date().toISOString(), step: text });
  const finish = async (status: string, reason: string, extra: Prisma.CompanyUpdateInput = {}) => {
    await prisma.company.update({ where: { id: company.id }, data: { status, statusReason: reason.slice(0, 500), researchedAt: now, attempts: { increment: 1 }, ...extra } });
  };
  step(`Zefix-Eintrag ${company.uid || company.sourceKey} (${company.zip} ${company.locality})`);

  // Stufe B vor der Kontaktrecherche: Name und Namensvarianten
  const pre = await checkCompany(prisma, company.name);
  if (pre.kind !== "NEW") {
    await finish(pre.kind === "EXCLUDED" ? "EXCLUDED" : "DUPLICATE", `${pre.kind === "EXCLUDED" ? "Ausgeschlossen" : "Bereits bekannt"}: ${pre.label}`);
    return;
  }

  const settings = await loadSettings(prisma);
  if (!company.reviewApproved) {
    const similar = await similarCompany(prisma, company.name, settings.reviewThreshold);
    if (similar) {
      await prisma.reviewCase.upsert({
        where: { companyId: company.id },
        create: { companyId: company.id, kind: "COMPANY_SIMILAR", candidate: company.name, matched: similar.value, matchedFrom: similar.label, score: similar.score },
        update: {},
      });
      await finish("REVIEW", `Prüffall: ähnlich wie «${similar.value}» (${similar.label}, Ähnlichkeit ${similar.score}). Keine automatische Zusammenführung.`);
      return;
    }
  }

  const site = await findWebsite(ctx.http, company);
  if (!site.match) {
    await finish("NO_WEBSITE", `Keine bestätigte offizielle Website (geprüft: ${site.tried.join(", ") || "keine Kandidaten"}).`);
    return;
  }
  step(`Website ${site.match.url} bestätigt: ${site.match.evidence}`);
  const domainCheck = await checkCompany(prisma, company.name, site.match.domain);
  if (domainCheck.kind !== "NEW") {
    await finish(domainCheck.kind === "EXCLUDED" ? "EXCLUDED" : "DUPLICATE", `Domain ${site.match.domain}: ${domainCheck.label}`, { website: site.match.url, domain: site.match.domain });
    return;
  }

  const pages: PageInput[] = [{ url: site.match.homepage.finalUrl, html: site.match.homepage.text }];
  for (const link of contactLinks(site.match.homepage.text, site.match.homepage.finalUrl, 6)) {
    const page = await safeGet(ctx.http, link);
    if (!page.blockedReason && page.text) pages.push({ url: page.finalUrl, html: page.text });
  }
  step(`${pages.length} Seiten gelesen`);
  const contacts = extractContacts(pages, site.match.domain);
  const industry = industryByKey(company.industryKey);
  const allText = pages.map((p) => pageText(p.html)).join("\n");
  const services = evidencedServices(industry, allText);
  const french = siteLanguage(site.match.homepage.text) === "fr";
  if (french) {
    // Regel Martin 24.12.2026: französischsprachige Firmen ausschliessen; sie zählen nicht zum Tagesziel.
    await finish("EXCLUDED", FRENCH_EXCLUSION, { website: site.match.url, domain: site.match.domain });
    return;
  }

  if (!contacts.length) {
    await finish("NO_CONTACT", "Keine persönliche Geschäftsadresse oder marketing@/kommunikation@ mit belegtem Namen gefunden.", { website: site.match.url, domain: site.match.domain });
    return;
  }

  let outcome = "NO_CONTACT";
  let reason = "";
  let admittedCount = 0;
  const promotion = activePromotion(settings.promotions, job.day);
  const region = regionByKey(company.regionKey);
  for (const contact of contacts) {
    if (admittedCount >= settings.maxContactsPerCompany) break;
    const person = `${contact.firstName} ${contact.lastName}`.trim();
    // Weitere Ansprechpersonen derselben Firma: Firma/Domain sind jetzt durch den ersten Lead belegt,
    // daher nur noch E-Mail und Person prüfen.
    const verdict = await check(prisma, admittedCount ? { email: contact.email, person, domain: site.match.domain, organisation: "" } : { email: contact.email, organisation: company.name, person, domain: "" }, admittedCount ? { includeDomain: false } : {});
    if (verdict.kind !== "NEW") {
      if (outcome !== "DONE") {
        outcome = verdict.kind === "EXCLUDED" ? "EXCLUDED" : "DUPLICATE";
        reason = `${contact.email}: ${verdict.label}`;
      }
      continue;
    }
    const missing: string[] = [];
    if (!person) missing.push("Ansprechperson");
    // Funktion «sofern vorhanden» (Auftrag 23.12.2026): fehlt sie öffentlich, bleibt der Lead gültig und wird so markiert.
    const draft = buildDraft({
      firstName: contact.firstName,
      lastName: contact.lastName,
      organisation: company.name,
      place: company.locality || region?.label || company.regionKey,
      domain: site.match.domain,
      industry,
      services,
      promotion,
    });
    if (!draft.complete) missing.push(...draft.issues);
    const verified = missing.length === 0;
    step(`${verified ? "Verifiziert" : "Offen"}: ${contact.email} auf ${contact.sourceUrl}`);
    const lead: Prisma.LeadUncheckedCreateInput = {
      researchId: researchId(contact.email),
      companyId: company.id,
      day: job.day,
      firstName: contact.firstName,
      lastName: contact.lastName,
      role: contact.role,
      organisation: company.name,
      place: company.locality,
      regionLabel: region?.label ?? company.regionKey,
      regionKey: company.regionKey,
      industryKey: industry.key,
      email: contact.email,
      website: site.match.url,
      sourceUrl: contact.sourceUrl,
      checkedAt: now,
      verification: verified ? "VERIFIED" : "OPEN",
      verificationNote: verified ? `Adresse wörtlich auf ${contact.sourceUrl}; Firma per ${site.match.evidence}${contact.role ? "" : "; Funktion nicht veröffentlicht"}` : `Fehlt: ${missing.join(" ")}`,
      serviceHook: draft.serviceHook,
      history: history as unknown as Prisma.InputJsonValue,
      subject: verified ? draft.subject : "",
      body: verified ? draft.body : "",
      contactStatus: CONTACT_STATUS,
      sheetsState: verified ? "PENDING" : "SKIPPED",
    };
    if (verified) {
      const admitted = await admitLead(prisma, lead, { email: contact.email, organisation: company.name, person, domain: site.match.domain }, { followUp: admittedCount > 0 });
      if (admitted.admitted) {
        console.log(`[lead] ${job.day} ${industry.key} | ${company.name} | ${person} | ${contact.role} | ${contact.email} | ${contact.sourceUrl}`);
        outcome = "DONE";
        admittedCount += 1;
        reason = admittedCount > 1 ? `${admittedCount} verifizierte Leads, zuletzt ${contact.email}` : `Verifizierter Lead ${contact.email}`;
        continue; // weitere Ansprechpersonen nur bis zur Freigaberegel maxContactsPerCompany
      }
      if (outcome !== "DONE") {
        outcome = "DUPLICATE";
        reason = admitted.reason;
      }
    } else {
      await prisma.lead.upsert({ where: { email: contact.email }, create: lead, update: {} });
      if (outcome !== "DONE") {
        outcome = outcome === "NO_CONTACT" ? "OPEN" : outcome;
        reason = reason || `Offene Verifikation: ${missing.join(" ")}`;
      }
    }
  }
  await finish(outcome === "OPEN" ? "NO_CONTACT" : outcome, reason, { website: site.match.url, domain: site.match.domain });
}

/* ------------------------------ Google Sheets ------------------------------ */

export interface SheetsSyncResult {
  confirmed: number;
  appended: number;
  blocker: string;
}

export async function handleSheetsSync(ctx: PipelineContext, day: string): Promise<SheetsSyncResult> {
  const prisma = ctx.prisma;
  const target = ctx.sheetsTarget ?? ctx.sheets;
  if (!target) return { confirmed: 0, appended: 0, blocker: "Google Sheets nicht verbunden: Service-Konto fehlt. Leads sind in der XLSX-Tagesdatei gesichert." };
  const tab = ctx.config.sheetsTab;
  const meta = await target.meta();
  if (!meta.tabs.some((t) => t.title === tab)) throw new SheetsFailure("schema", `Blatt «${tab}» fehlt in «${meta.title}».`);
  const rows = await target.readTab(tab);
  const header = rows[0] ?? [];
  const { map, missing } = headerMap(header);
  if (missing.length) throw new SheetsFailure("schema", `Spalten fehlen im Blatt «${tab}»: ${missing.join(", ")}. Es wird nichts geschrieben.`);
  const hintsIdx = map.get("Hinweise")!;
  const confirmOrNull = async (leads: Lead[], current: string[][]) => {
    const byMarker = new Map(current.slice(1).map((r) => [markerOf(r, hintsIdx), r]));
    const ok: string[] = [];
    for (const lead of leads) {
      const row = byMarker.get(lead.researchId);
      if (!row) continue;
      const expected = leadSheetValues(lead);
      const same = [...map].every(([field, idx]) => (row[idx] ?? "") === (expected[field] ?? ""));
      if (same) ok.push(lead.id);
    }
    if (ok.length) await prisma.lead.updateMany({ where: { id: { in: ok } }, data: { sheetsState: "CONFIRMED", sheetsConfirmedAt: new Date() } });
    return ok;
  };
  const pending = await prisma.lead.findMany({ where: { verification: "VERIFIED", sheetsState: { in: ["PENDING", "APPENDED"] } }, orderBy: { createdAt: "asc" } });
  // Wiederaufnahme: bereits geschriebene (z. B. vor einem Abbruch) zuerst rücklesen
  const already = await confirmOrNull(pending, rows);
  let confirmed = already.length;
  let appended = 0;
  const conflicted = pending.filter((l) => !already.includes(l.id) && new Set(rows.slice(1).map((r) => markerOf(r, hintsIdx))).has(l.researchId));
  if (conflicted.length) {
    await logEvent(ctx, day, "WARN", "SHEETS_CONFLICT", `${conflicted.length} Zeilen mit Recherche-ID weichen ab (manuell geändert?). Kein erneutes Anhängen.`);
  }
  const todo = pending.filter((l) => !already.includes(l.id) && !conflicted.includes(l));
  for (let i = 0; i < todo.length; i += ctx.config.sheetBlockSize) {
    const block = todo.slice(i, i + ctx.config.sheetBlockSize);
    const batch = await prisma.sheetBatch.create({ data: { day, researchIds: block.map((l) => l.researchId) } });
    await prisma.lead.updateMany({ where: { id: { in: block.map((l) => l.id) } }, data: { sheetsState: "APPENDED" } });
    try {
      await target.append(tab, block.map((lead) => rowFor(leadSheetValues(lead), map, header.length)));
    } catch (error) {
      // Unklarer Status: beim nächsten Lauf wird zuerst zurückgelesen (kein Doppelimport)
      await prisma.sheetBatch.update({ where: { id: batch.id }, data: { status: "FAILED", message: (error as Error).message.slice(0, 500) } });
      const after = await target.readTab(tab).catch(() => null);
      if (after) confirmed += (await confirmOrNull(block, after)).length;
      throw error;
    }
    appended += block.length;
    const after = await target.readTab(tab);
    const ok = await confirmOrNull(block, after);
    confirmed += ok.length;
    await prisma.sheetBatch.update({
      where: { id: batch.id },
      data: { status: ok.length === block.length ? "CONFIRMED" : "APPENDED", message: `${ok.length}/${block.length} rückgelesen` },
    });
    if (ok.length !== block.length) throw new SheetsFailure("provider", `Nur ${ok.length} von ${block.length} Zeilen beim Rücklesen bestätigt. Weitere Blöcke angehalten.`);
  }
  return { confirmed, appended, blocker: "" };
}

/* ------------------------------ Steuerung ------------------------------ */

export async function setCheckpoint(prisma: Db, day: string, patch: Record<string, unknown>): Promise<void> {
  const run = await prisma.run.findUnique({ where: { day } });
  if (!run) return;
  const checkpoint = { ...((run.checkpoint ?? {}) as Record<string, unknown>), ...patch, savedAt: new Date().toISOString() };
  await prisma.run.update({ where: { day }, data: { checkpoint: checkpoint as Prisma.InputJsonValue } });
}

export function baseQuotas(settings?: Pick<EngineSettings, "dailyTarget" | "industries">): Record<string, number> {
  return settings ? quotasFor(settings) : Object.fromEntries(INDUSTRIES.map((i) => [i.key, i.quota]));
}

export async function deliveredByIndustry(prisma: Db, day: string): Promise<Record<string, number>> {
  const groups = await prisma.lead.groupBy({ by: ["industryKey"], where: { day, verification: "VERIFIED" }, _count: true });
  return Object.fromEntries(groups.map((g) => [g.industryKey, g._count]));
}

/* ------------------------------ Kostenkontrolle ------------------------------ */

/** Erfasst Kosten (z. B. kostenpflichtige API-Aufrufe) am Tageslauf. */
export async function addCost(ctx: PipelineContext, day: string, chf: number, label: string): Promise<void> {
  if (!(chf > 0)) return;
  await ctx.prisma.run.updateMany({ where: { day }, data: { costChf: { increment: chf } } });
  await logEvent(ctx, day, "INFO", "COST", `${label}: CHF ${chf.toFixed(4)}`);
}

export async function monthCostChf(prisma: Db, day: string): Promise<number> {
  const agg = await prisma.run.aggregate({ where: { day: { startsWith: day.slice(0, 7) } }, _sum: { costChf: true } });
  return agg._sum.costChf ?? 0;
}

/**
 * Prüft Tages- und Monatsbudget. Bei Erreichen wird der Lauf kontrolliert
 * pausiert; der Zwischenstand bleibt vollständig gespeichert.
 */
export async function enforceBudget(ctx: PipelineContext, day: string, settings: EngineSettings): Promise<string> {
  const run = await ctx.prisma.run.findUnique({ where: { day } });
  if (!run || run.status !== "RUNNING") return "";
  const month = await monthCostChf(ctx.prisma, day);
  let reason = "";
  if (settings.costLimitDayChf >= 0 && run.costChf > 0 && run.costChf >= settings.costLimitDayChf) reason = `Tageskostenlimit von CHF ${settings.costLimitDayChf} erreicht (CHF ${run.costChf.toFixed(2)}).`;
  else if (month > 0 && month >= settings.costLimitMonthChf) reason = `Monatskostenlimit von CHF ${settings.costLimitMonthChf} erreicht (CHF ${month.toFixed(2)}).`;
  if (!reason) return "";
  await ctx.prisma.run.update({ where: { day }, data: { status: "PAUSED", pausedReason: reason } });
  await setCheckpoint(ctx.prisma, day, { pausedForBudget: true });
  await logEvent(ctx, day, "WARN", "BUDGET_PAUSE", `${reason} Lauf pausiert, Zwischenstand gesichert. Fortsetzen nach Anpassung des Limits.`);
  return reason;
}

/* ------------------------------ Lauf ------------------------------ */

/** Startet oder setzt den Tageslauf fort (idempotent, beliebig oft aufrufbar). */
/**
 * Bestehenden Vorrat einmal je Version der Branchenzuordnung neu zuordnen
 * (nur Firmen im Vorrat oder mangels Branche ausgeschlossene; bereits recherchierte bleiben).
 */
export async function reclassifyPool(ctx: PipelineContext, day: string): Promise<number> {
  const prisma = ctx.prisma;
  const row = await prisma.setting.findUnique({ where: { key: "classifier" } });
  if (Number((row?.value as { version?: number } | null)?.version ?? 1) >= CLASSIFIER_VERSION) return 0;
  let changed = 0;
  let cursor: string | undefined;
  for (;;) {
    const batch = await prisma.company.findMany({
      where: { OR: [{ status: "POOL" }, { status: "OUT_OF_SCOPE", statusReason: { startsWith: "Branche" } }] },
      orderBy: { id: "asc" },
      take: 1000,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: { id: true, name: true, purpose: true, industryKey: true, status: true },
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].id;
    for (const company of batch) {
      const key = classifyIndustry(`${company.name} ${company.purpose}`)?.key ?? "";
      if (key === company.industryKey) continue;
      await prisma.company.updateMany({
        where: { id: company.id, status: company.status },
        data: key ? { industryKey: key, status: "POOL", statusReason: "" } : { industryKey: "", status: "OUT_OF_SCOPE", statusReason: "Branche aus Zefix-Zweck nicht zuordenbar." },
      });
      changed += 1;
    }
  }
  await prisma.setting.upsert({ where: { key: "classifier" }, create: { key: "classifier", value: { version: CLASSIFIER_VERSION } }, update: { value: { version: CLASSIFIER_VERSION } } });
  await logEvent(ctx, day, "INFO", "RECLASSIFY", `Branchenzuordnung v${CLASSIFIER_VERSION}: ${changed} Firmen im Vorrat neu zugeordnet.`);
  return changed;
}

/**
 * Leads, die vor der Regel vom 24.12.2026 mit französischsprachiger Website aufgenommen wurden,
 * nachträglich ausschliessen (zählen nicht mehr zum Tagesziel, werden nicht mehr geschrieben).
 */
export async function excludeFrenchLeads(ctx: PipelineContext, day: string): Promise<number> {
  const prisma = ctx.prisma;
  const leads = await prisma.lead.findMany({ where: { verification: "VERIFIED", verificationNote: { contains: FRENCH_HINT } }, select: { id: true, companyId: true, email: true } });
  for (const lead of leads) {
    await prisma.lead.update({ where: { id: lead.id }, data: { verification: "EXCLUDED", verificationNote: FRENCH_EXCLUSION, sheetsState: "SKIPPED" } });
    if (lead.companyId) await prisma.company.updateMany({ where: { id: lead.companyId }, data: { status: "EXCLUDED", statusReason: FRENCH_EXCLUSION } });
  }
  if (leads.length) await logEvent(ctx, day, "INFO", "EXCLUDE_FR", `${leads.length} Leads mit französischsprachiger Website nachträglich ausgeschlossen.`);
  return leads.length;
}

export async function startOrResume(ctx: PipelineContext, day: string, trigger: string): Promise<void> {
  const prisma = ctx.prisma;
  const settings = await loadSettings(prisma);
  await reclassifyPool(ctx, day);
  await excludeFrenchLeads(ctx, day);
  const existing = await prisma.run.findUnique({ where: { day } });
  if (!existing) {
    await prisma.run.create({ data: { day, trigger, target: settings.dailyTarget, quotas: quotasFor(settings), checkpoint: { startedBy: trigger, regions: settings.regions, industries: settings.industries } } });
    await logEvent(ctx, day, "INFO", "RUN_START", `Tageslauf gestartet (${trigger}). Ziel ${settings.dailyTarget} verifizierte neue Leads, ${settings.regions.length} Regionen, ${settings.industries.length} Branchen.`);
  } else if (existing.status !== "RUNNING") {
    await prisma.run.update({ where: { day }, data: { status: "RUNNING", finishedAt: null, pausedReason: "", target: Math.max(existing.target, settings.dailyTarget) } });
    await logEvent(ctx, day, "INFO", "RUN_RESUME", `Tageslauf fortgesetzt (${trigger}).`);
  }
  // Masterabgleich: einmal je Tag, und erneut, solange er nicht gelungen ist (z. B. Schlüssel erst später gültig).
  const run = await prisma.run.findUniqueOrThrow({ where: { day } });
  const synced = Boolean(((run.checkpoint ?? {}) as { masterSynced?: boolean }).masterSynced);
  const pendingSync = await prisma.job.count({ where: { day, type: "DEDUPE_SYNC", status: { in: ["QUEUED", "RUNNING"] } } });
  if (!synced && !pendingSync) {
    const created = await enqueue(prisma, { key: `dedupe:${day}`, type: "DEDUPE_SYNC", day, payload: {}, maxAttempts: 3 });
    if (!created && ctx.sheets) await enqueue(prisma, { key: `dedupe:${day}:${Date.now()}`, type: "DEDUPE_SYNC", day, payload: {}, maxAttempts: 3 });
  }
  const pool = await inScopePoolSize(prisma);
  if (pool < ctx.config.poolTarget) {
    for (const canton of CANTONS) {
      const state = await prisma.sourceState.findUnique({ where: { source: `zefix:${canton}` } });
      const cursor = (state?.cursor ?? {}) as { below?: number | null; filterVersion?: number };
      const current = cursor.filterVersion === ZEFIX_FILTER_VERSION;
      if (state?.exhausted && current) continue;
      // Neue Filterregeln: von vorne nachlesen, bekannte Firmen werden übersprungen (skipDuplicates).
      const below = current ? cursor.below ?? null : null;
      await enqueue(prisma, { key: `pool:${canton}:v${ZEFIX_FILTER_VERSION}:${below ?? "start"}`, type: "POOL_PAGE", day, payload: { canton, below } });
    }
  }
  await requalifyOpenLeads(ctx, day);
  await planResearch(ctx, day);
}

/**
 * Offene Verifikationen mit belegter Person, denen die Funktion fehlte oder deren
 * Entwurf an einer inzwischen korrigierten Prüfregel scheiterte, erfüllen seit dem
 * Auftrag vom 23.12.2026 die Regel «Funktion sofern vorhanden». Sie werden mit
 * neuem Entwurf und Qualitätskontrolle nachqualifiziert, transaktionssicher.
 */
export async function requalifyOpenLeads(ctx: PipelineContext, day: string): Promise<number> {
  const prisma = ctx.prisma;
  const settings = await loadSettings(prisma);
  const open = await prisma.lead.findMany({ where: { day, verification: "OPEN", verificationNote: { startsWith: "Fehlt:" }, NOT: { verificationNote: { contains: "Ansprechperson" } } } });
  let done = 0;
  for (const lead of open) {
    const already = await prisma.lead.count({ where: { companyId: lead.companyId, verification: "VERIFIED" } });
    if (already >= settings.maxContactsPerCompany) continue;
    const industry = industryByKey(lead.industryKey);
    const services = lead.serviceHook ? lead.serviceHook.replace(/\s*\(belegt auf.*\)$/, "").split(/, | und /).filter(Boolean) : [];
    const domain = lead.serviceHook.match(/\(belegt auf (.+)\)$/)?.[1] ?? "";
    const draft = buildDraft({ firstName: lead.firstName, lastName: lead.lastName, organisation: lead.organisation, place: lead.place || lead.regionLabel, domain, industry, services, promotion: activePromotion(settings.promotions, day) });
    if (!draft.complete || !domain) continue;
    const person = `${lead.firstName} ${lead.lastName}`.trim();
    const verdict = await check(prisma, already ? { email: lead.email, person, domain, organisation: "" } : { email: lead.email, organisation: lead.organisation, person, domain: "" }, already ? { includeDomain: false } : {});
    if (verdict.kind !== "NEW") continue;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.lead.update({ where: { id: lead.id }, data: { verification: "VERIFIED", verificationNote: `Adresse wörtlich auf ${lead.sourceUrl}; Funktion nicht veröffentlicht (nachqualifiziert)`, subject: draft.subject, body: draft.body, sheetsState: "PENDING" } });
        const keys = keysFor({ email: lead.email, organisation: lead.organisation, person, domain });
        const rows = keys.map((k) => ({ kind: k.kind, value: k.value, origin: "LEAD", label: `Neuer Lead ${day}`, refId: lead.id }));
        const shared = already ? rows.filter((r) => r.kind === "COMPANY" || r.kind === "DOMAIN") : [];
        await tx.dedupeKey.createMany({ data: rows.filter((r) => !shared.includes(r)) });
        if (shared.length) await tx.dedupeKey.createMany({ data: shared, skipDuplicates: true });
      });
      done += 1;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
  if (done) await logEvent(ctx, day, "INFO", "REQUALIFY", `${done} offene Verifikationen nachqualifiziert (Funktion nicht veröffentlicht, Regel «sofern vorhanden»).`);
  return done;
}

/**
 * Plant Firmen je Branche ein, verteilt auf die gewählten Regionen
 * (abwechselnd, damit jeder Regionalagent Arbeit hat). Fehlt einer Branche
 * oder Region der Vorrat, übernehmen die übrigen dynamisch.
 */
export async function planResearch(ctx: PipelineContext, day: string): Promise<{ quotas: Record<string, number>; exhausted: string[] }> {
  const prisma = ctx.prisma;
  const settings = await loadSettings(prisma);
  const run = await prisma.run.findUnique({ where: { day } });
  const base = quotasFor({ dailyTarget: run?.target ?? settings.dailyTarget, industries: settings.industries });
  if (!run || run.status !== "RUNNING") return { quotas: base, exhausted: [] };
  if (ctx.config.requireMaster && !((run.checkpoint ?? {}) as { masterSynced?: boolean }).masterSynced) {
    // Ohne vollständigen Masterlisten-Abgleich werden keine Kontakte gesucht (Dublettenschutz).
    return { quotas: base, exhausted: [] };
  }
  if (await enforceBudget(ctx, day, settings)) return { quotas: base, exhausted: [] };
  const regions = REGIONS.filter((r) => settings.regions.includes(r.key)).map((r) => r.key);
  const industries = INDUSTRIES.filter((i) => settings.industries.includes(i.key));
  const delivered = await deliveredByIndustry(prisma, day);
  const poolOpen = await prisma.company.groupBy({ by: ["industryKey"], where: { status: "POOL", industryKey: { not: "" }, regionKey: { in: regions } }, _count: true });
  const queued = await prisma.job.groupBy({ by: ["industryKey"], where: { day, type: "RESEARCH_COMPANY", status: { in: ["QUEUED", "RUNNING"] } }, _count: true });
  const open = Object.fromEntries(poolOpen.map((g) => [g.industryKey, g._count]));
  const inFlight = Object.fromEntries(queued.map((g) => [g.industryKey, g._count]));
  const poolJobsPending = await prisma.job.count({ where: { type: "POOL_PAGE", status: { in: ["QUEUED", "RUNNING"] } } });
  const exhausted = new Set(industries.filter((i) => !open[i.key] && !inFlight[i.key] && !poolJobsPending).map((i) => i.key));
  const quotas = redistributeQuotas(base, delivered, exhausted);
  await prisma.run.update({ where: { day }, data: { quotas } });
  const requestsToday = await requestsUsed(prisma, day);
  if (requestsToday >= ctx.config.maxRequestsPerDay) {
    await logEvent(ctx, day, "WARN", "BUDGET", `Tageslimit von ${ctx.config.maxRequestsPerDay} Abrufen erreicht. Keine weiteren Firmen eingeplant.`);
    return { quotas, exhausted: [...exhausted] };
  }
  const perLead = settings.companiesPerLead || ctx.config.companiesPerLead;
  for (const industry of industries) {
    const remaining = Math.max(0, (quotas[industry.key] ?? 0) - (delivered[industry.key] ?? 0));
    const want = Math.ceil(remaining * perLead) - (inFlight[industry.key] ?? 0);
    if (want <= 0) continue;
    const take = Math.min(want, 400);
    // Je Region einen Anteil holen und abwechselnd einplanen; leere Regionen geben ihren Anteil ab.
    const perRegion = await Promise.all(
      regions.map((regionKey) =>
        prisma.company.findMany({ where: { status: "POOL", industryKey: industry.key, regionKey }, orderBy: [{ createdAt: "asc" }], take, select: { id: true, regionKey: true } }),
      ),
    );
    const picked: { id: string; regionKey: string }[] = [];
    for (let round = 0; picked.length < take && perRegion.some((list) => list.length > round); round += 1) {
      for (const list of perRegion) if (list[round] && picked.length < take) picked.push(list[round]);
    }
    for (const company of picked) {
      const claimed = await prisma.company.updateMany({ where: { id: company.id, status: "POOL" }, data: { status: "QUEUED" } });
      if (!claimed.count) continue;
      await enqueue(prisma, { key: `research:${company.id}:${Date.now()}`, type: "RESEARCH_COMPANY", day, industryKey: industry.key, regionKey: company.regionKey, payload: { companyId: company.id }, maxAttempts: 3 });
    }
  }
  return { quotas, exhausted: [...exhausted] };
}

export async function requestsUsed(prisma: Db, day: string): Promise<number> {
  const run = await prisma.run.findUnique({ where: { day } });
  return Number(((run?.checkpoint ?? {}) as { requests?: number }).requests ?? 0);
}

/** Lauf abschliessen, wenn Ziel erreicht oder nichts mehr zu tun ist. */
export async function maybeFinish(ctx: PipelineContext, day: string): Promise<boolean> {
  const prisma = ctx.prisma;
  const run = await prisma.run.findUnique({ where: { day } });
  if (!run || run.status !== "RUNNING") return false;
  const verified = await prisma.lead.count({ where: { day, verification: "VERIFIED" } });
  if (ctx.config.requireMaster && !((run.checkpoint ?? {}) as { masterSynced?: boolean }).masterSynced) {
    const busy = await prisma.job.count({ where: { day, status: { in: ["QUEUED", "RUNNING"] }, type: { in: ["POOL_PAGE", "DEDUPE_SYNC"] } } });
    if (busy === 0) {
      // Ohne Masterabgleich wird nicht recherchiert; der Lauf wartet statt mit Fehlmenge zu enden.
      await prisma.run.update({ where: { day }, data: { status: "PAUSED", pausedReason: "Masterliste nicht verbunden: Google-Schlüssel fehlt oder ist ungültig. Die Kontaktsuche startet nach dem Abgleich." } });
      await logEvent(ctx, day, "WARN", "RUN_WAIT_MASTER", "Lauf wartet auf den Masterlisten-Abgleich (Google-Schlüssel).");
    }
    return false;
  }
  const pendingJobs = await prisma.job.count({ where: { day, status: { in: ["QUEUED", "RUNNING"] }, type: { in: ["RESEARCH_COMPANY", "POOL_PAGE", "DEDUPE_SYNC"] } } });
  if (verified >= run.target || pendingJobs === 0) {
    if (verified >= run.target) await releaseQueued(prisma, day);
    await prisma.run.update({ where: { day }, data: { status: "COMPLETED", finishedAt: new Date() } });
    await logEvent(ctx, day, verified >= run.target ? "INFO" : "WARN", "RUN_END", verified >= run.target ? `Tagesziel erreicht: ${verified} verifizierte neue Leads.` : `Lauf beendet mit ${verified} von ${run.target} Leads. Fehlmenge ${run.target - verified}.`);
    return true;
  }
  return false;
}

/** Nicht mehr benötigte eingeplante Firmen gehen zurück in den Vorrat. */
export async function releaseQueued(prisma: Db, day: string): Promise<number> {
  const jobs = await prisma.job.findMany({ where: { day, type: "RESEARCH_COMPANY", status: "QUEUED" }, select: { id: true, payload: true } });
  if (!jobs.length) return 0;
  await prisma.job.updateMany({ where: { id: { in: jobs.map((j) => j.id) }, status: "QUEUED" }, data: { status: "CANCELLED" } });
  const ids = jobs.map((j) => String((j.payload as { companyId?: string }).companyId));
  await prisma.company.updateMany({ where: { id: { in: ids }, status: "QUEUED" }, data: { status: "POOL" } });
  return jobs.length;
}
