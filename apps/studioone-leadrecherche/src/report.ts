// Tagesrapport und Statusansicht. Alle Zahlen kommen direkt aus der
// Datenbank; nichts wird geschätzt oder aufgefüllt.
import type { Db } from "./db.js";
import { DAILY_TARGET, INDUSTRIES, REGIONS, industryByKey } from "./domain.js";
import { swissDate } from "./time.js";
import { loadSettings } from "./settings.js";

export interface Advice {
  problem: string;
  action: string;
  owner: string;
}

export interface DayStatus {
  day: string;
  run: { status: string; startedAt: string | null; finishedAt: string | null; trigger: string } | null;
  target: number;
  pool: { total: number; inScope: number; open: number; target: number };
  processedToday: number;
  identifiedContacts: number;
  verifiedNew: number;
  openVerifications: number;
  duplicates: number;
  excludedCustomers: number;
  legacyGaps: number;
  drafts: number;
  sheetsConfirmed: number;
  xlsxSaved: number;
  errors: number;
  costChf: number;
  requests: number;
  shortfall: number;
  byIndustry: { key: string; label: string; quota: number; delivered: number }[];
  byRegion: { key: string; label: string; delivered: number; processed: number }[];
  runtimeMinutes: number;
  sources: { name: string; detail: string }[];
  reviewOpen: number;
  pausedReason: string;
  costMonthChf: number;
  sheetsFailed: number;
  noWebsite: number;
  noContact: number;
  advice: Advice[];
  masterSynced: boolean;
  recentErrors: { at: string; message: string }[];
}

export async function dayStatus(prisma: Db, day: string, options: { sheetsConfigured: boolean } = { sheetsConfigured: false }): Promise<DayStatus> {
  const run = await prisma.run.findUnique({ where: { day } });
  const checkpoint = (run?.checkpoint ?? {}) as Record<string, unknown>;
  const start = run?.startedAt ?? new Date(`${day}T00:00:00Z`);
  const [total, inScope, open] = await Promise.all([
    prisma.company.count(),
    prisma.company.count({ where: { industryKey: { not: "" } } }),
    prisma.company.count({ where: { status: "POOL", industryKey: { not: "" } } }),
  ]);
  const researchedToday = { researchedAt: { gte: start } };
  const [processed, duplicates, excluded, noWebsite, noContact] = await Promise.all([
    prisma.company.count({ where: researchedToday }),
    prisma.company.count({ where: { ...researchedToday, status: "DUPLICATE" } }),
    prisma.company.count({ where: { ...researchedToday, status: "EXCLUDED" } }),
    prisma.company.count({ where: { ...researchedToday, status: "NO_WEBSITE" } }),
    prisma.company.count({ where: { ...researchedToday, status: "NO_CONTACT" } }),
  ]);
  const [verified, openLeads, drafts, sheetsConfirmed, legacyGaps, errorCount, recent] = await Promise.all([
    prisma.lead.count({ where: { day, verification: "VERIFIED" } }),
    prisma.lead.count({ where: { day, verification: "OPEN" } }),
    prisma.lead.count({ where: { day, verification: "VERIFIED", subject: { not: "" }, body: { not: "" } } }),
    prisma.lead.count({ where: { day, verification: "VERIFIED", sheetsState: "CONFIRMED" } }),
    prisma.legacyGap.count(),
    prisma.runEvent.count({ where: { day, level: "ERROR" } }),
    prisma.runEvent.findMany({ where: { day, level: { in: ["ERROR", "WARN"] } }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const delivered = await prisma.lead.groupBy({ by: ["industryKey"], where: { day, verification: "VERIFIED" }, _count: true });
  const [regionLeads, regionProcessed, reviewOpen, sheetsFailed, websites, sourceStates, monthAgg] = await Promise.all([
    prisma.lead.groupBy({ by: ["regionKey"], where: { day, verification: "VERIFIED" }, _count: true }),
    prisma.company.groupBy({ by: ["regionKey"], where: researchedToday, _count: true }),
    prisma.reviewCase.count({ where: { status: "OPEN" } }),
    prisma.sheetBatch.count({ where: { day, status: "FAILED" } }),
    prisma.company.count({ where: { ...researchedToday, domain: { not: "" } } }),
    prisma.sourceState.findMany(),
    prisma.run.aggregate({ where: { day: { startsWith: day.slice(0, 7) } }, _sum: { costChf: true } }),
  ]);
  const leadByRegion = Object.fromEntries(regionLeads.map((r) => [r.regionKey, r._count]));
  const processedByRegion = Object.fromEntries(regionProcessed.map((r) => [r.regionKey, r._count]));
  const zefixRequests = sourceStates.filter((st) => st.source.startsWith("zefix:")).reduce((sum, st) => sum + st.requests, 0);
  const end = run?.finishedAt ?? (run ? new Date() : start);
  const deliveredMap = Object.fromEntries(delivered.map((d) => [d.industryKey, d._count]));
  const quotas = (run?.quotas ?? {}) as Record<string, number>;
  const target = run?.target ?? (await loadSettings(prisma)).dailyTarget ?? DAILY_TARGET;
  const status: DayStatus = {
    day,
    run: run ? { status: run.status, startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() ?? null, trigger: run.trigger } : null,
    target,
    pool: { total, inScope, open, target: 5000 },
    processedToday: processed,
    identifiedContacts: verified + openLeads,
    verifiedNew: verified,
    openVerifications: openLeads,
    duplicates,
    excludedCustomers: excluded,
    legacyGaps,
    drafts,
    sheetsConfirmed,
    xlsxSaved: Number(checkpoint.xlsxConfirmed ?? 0),
    errors: errorCount,
    costChf: run?.costChf ?? 0,
    requests: Number(checkpoint.requests ?? 0),
    shortfall: Math.max(0, target - verified),
    byIndustry: INDUSTRIES.filter((i) => quotas[i.key] !== undefined || deliveredMap[i.key]).map((i) => ({ key: i.key, label: i.label, quota: quotas[i.key] ?? 0, delivered: deliveredMap[i.key] ?? 0 })),
    byRegion: REGIONS.map((r) => ({ key: r.key, label: r.label, delivered: leadByRegion[r.key] ?? 0, processed: processedByRegion[r.key] ?? 0 })),
    runtimeMinutes: run ? Math.max(0, Math.round((end.getTime() - run.startedAt.getTime()) / 60_000)) : 0,
    sources: [
      { name: "Zefix (Handelsregister, Open Government Data via LINDAS)", detail: `${zefixRequests} Abfragen insgesamt, Vorrat ${inScope} Firmen` },
      { name: "Offizielle Unternehmenswebsites (Impressum, Team, Kontakt)", detail: `${websites} Websites heute geprüft` },
    ],
    reviewOpen,
    pausedReason: run?.pausedReason ?? "",
    costMonthChf: monthAgg._sum.costChf ?? 0,
    sheetsFailed,
    noWebsite,
    noContact,
    advice: [],
    masterSynced: Boolean(checkpoint.masterSynced),
    recentErrors: recent.map((e) => ({ at: e.createdAt.toISOString(), message: e.message })),
  };
  status.advice = adviceFor(status, options.sheetsConfigured);
  return status;
}

export function adviceFor(s: DayStatus, sheetsConfigured: boolean): Advice[] {
  const advice: Advice[] = [];
  if (!sheetsConfigured) {
    advice.push({
      problem: "Google Sheets ist nicht verbunden. Neue Leads werden nicht in die Masterliste geschrieben und nicht gegen sie abgeglichen.",
      action: "JSON-Schlüssel des Service-Kontos in Render als Secret File «google-service-account.json» hochladen. Bis dahin die XLSX-Tagesdatei verwenden.",
      owner: "Martin (Render), danach Claude (Prüfung)",
    });
  }
  if (s.run && !s.masterSynced) {
    advice.push({ problem: "Der Abgleich mit der Masterliste ist noch nicht erfolgt. Bis dahin werden keine Kontakte gesucht, damit keine Dubletten entstehen.", action: "Service-Konto prüfen; der Abgleich startet automatisch.", owner: "Claude / Martin" });
  }
  if (s.pool.inScope < 1000 && s.run) {
    advice.push({ problem: "Der Unternehmensvorrat ist noch klein.", action: "Recherche laufen lassen; der Vorrat wird automatisch aus Zefix ergänzt.", owner: "automatisch" });
  }
  if (s.run?.status === "COMPLETED" && s.shortfall > 0) {
    advice.push({
      problem: `Tagesziel um ${s.shortfall} Leads verfehlt.`,
      action: s.pool.open === 0 ? "Vorrat erschöpft: weitere Regionen oder Verzeichnisse freigeben." : "Morgen erneut laufen lassen; offene Verifikationen prüfen.",
      owner: "Martin (Freigabe weiterer Quellen)",
    });
  }
  if (s.pausedReason) advice.push({ problem: s.pausedReason, action: "Kostenlimit in den Einstellungen prüfen und die Recherche fortsetzen.", owner: "Martin" });
  if (s.reviewOpen > 0) advice.push({ problem: `${s.reviewOpen} Prüffälle mit unsicherer Firmenübereinstimmung.`, action: "Unter «Prüffälle» je Fall «Neue Firma» oder «Dublette» wählen.", owner: "Martin oder Nora" });
  if (s.errors > 0) advice.push({ problem: `${s.errors} Fehler im Protokoll.`, action: "Einzelne Firmen wurden übersprungen; der Lauf ging weiter. Details im Protokoll.", owner: "Claude (technische Prüfung)" });
  return advice;
}

export function reportTable(s: DayStatus): Record<string, string | number> {
  return {
    Datum: swissDate(s.day),
    "Laufzeit (Minuten)": s.runtimeMinutes,
    "Durchsuchte Quellen": s.sources.map((q) => `${q.name}: ${q.detail}`).join(" | "),
    "Recherchierte Unternehmen": s.processedToday,
    "Neu identifizierte Kontakte": s.identifiedContacts,
    "Vollständig verifizierte neue Leads": s.verifiedNew,
    Dubletten: s.duplicates,
    "Ausgeschlossene Bestandskunden/Ausschlüsse": s.excludedCustomers,
    "Historische Nachträge (separat, nicht gezählt)": s.legacyGaps,
    "Vollständige Betreffzeilen": s.drafts,
    "Vollständige Mailentwürfe": s.drafts,
    "In XLSX gesicherte Kontakte (rückgelesen)": s.xlsxSaved,
    "In Google Sheets gespeichert und rückgelesen": s.sheetsConfirmed,
    "Fehlgeschlagene Schreibvorgänge": s.sheetsFailed,
    "Offene Prüffälle": s.reviewOpen,
    "Offene Verifikationen": s.openVerifications,
    Fehler: s.errors,
    "API- und KI-Kosten CHF (Tag)": s.costChf,
    "API- und KI-Kosten CHF (Monat)": s.costMonthChf,
    "Abrufe (Anzahl)": s.requests,
    Tagesziel: s.target,
    "Fehlmenge zum Tagesziel": s.shortfall,
    "Versendete E-Mails": 0,
  };
}

export function reportText(s: DayStatus, subjects: { organisation: string; subject: string; body: string }[]): string {
  const lines = [
    `Tagesrapport Leadrecherche ${swissDate(s.day)}`,
    "",
    ...Object.entries(reportTable(s)).map(([k, v]) => `${k}: ${v}`),
    "",
    "Branchen:",
    ...s.byIndustry.map((b) => `- ${b.label}: ${b.delivered} von ${b.quota}`),
    "",
    "Regionen:",
    ...s.byRegion.map((r) => `- ${r.label}: ${r.delivered} Leads aus ${r.processed} geprüften Unternehmen`),
    "",
    "Hindernisse:",
    ...(s.advice.length ? s.advice.map((a) => `- ${a.problem} Massnahme: ${a.action} Zuständig: ${a.owner}`) : ["- keine"]),
    "",
    "Betreffzeilen und Mailentwürfe:",
    ...subjects.flatMap((d) => [`### ${d.organisation}`, `Betreff: ${d.subject}`, d.body, ""]),
  ];
  return lines.join("\n");
}

export { industryByKey };

export interface PeriodStats {
  days: number;
  runDays: number;
  verified: number;
  processed: number;
  sheetsConfirmed: number;
  costChf: number;
  perDay: number;
  targetHitDays: number;
}

/** Historische Statistik über 7, 30 und 90 Tage (Kalendertage Europe/Zurich). */
export async function periodStats(prisma: Db, today: string, days: number): Promise<PeriodStats> {
  const from = new Date(`${today}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - (days - 1));
  const fromDay = from.toISOString().slice(0, 10);
  const runs = await prisma.run.findMany({ where: { day: { gte: fromDay, lte: today } } });
  const [verified, sheetsConfirmed, processed] = await Promise.all([
    prisma.lead.count({ where: { day: { gte: fromDay, lte: today }, verification: "VERIFIED" } }),
    prisma.lead.count({ where: { day: { gte: fromDay, lte: today }, verification: "VERIFIED", sheetsState: "CONFIRMED" } }),
    prisma.company.count({ where: { researchedAt: { gte: new Date(`${fromDay}T00:00:00Z`) } } }),
  ]);
  const perDayLeads = await prisma.lead.groupBy({ by: ["day"], where: { day: { gte: fromDay, lte: today }, verification: "VERIFIED" }, _count: true });
  const targets = new Map(runs.map((r) => [r.day, r.target]));
  const targetHitDays = perDayLeads.filter((d) => d._count >= (targets.get(d.day) ?? DAILY_TARGET)).length;
  const costChf = runs.reduce((sum, r) => sum + r.costChf, 0);
  return { days, runDays: runs.length, verified, processed, sheetsConfirmed, costChf, perDay: runs.length ? Math.round((verified / runs.length) * 10) / 10 : 0, targetHitDays };
}
