// Integrationstests gegen echtes PostgreSQL (eingebettet) mit synthetischem Web.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import { setupDb, resetDb, teardownDb, fakeWeb, context, sparqlResult, companySite, MASTER_HEADER, type Route } from "./helpers.js";
import { LINDAS_ENDPOINT } from "../src/sources/zefix.js";
import { Engine } from "../src/engine.js";
import { startOrResume, handleSheetsSync, planResearch, addCost, type PipelineContext } from "../src/pipeline.js";
import { saveSettings } from "../src/settings.js";
import { openReviewCases, resolveReviewCase } from "../src/review.js";
import { importLegacyFile } from "../src/legacy.js";
import ExcelJS from "exceljs";
import { memorySheets } from "../src/sheets.js";
import { admitLead } from "../src/dedupe.js";
import { claim, recoverExpired, enqueue } from "../src/queue.js";
import { dayStatus } from "../src/report.js";
import { buildDayWorkbook, readBackWorkbook } from "../src/export.js";
import { CONTACT_STATUS } from "../src/domain.js";

let db: PrismaClient;
const DAY = "2026-12-07";

before(async () => {
  db = await setupDb();
});
after(async () => {
  await teardownDb();
});
beforeEach(async () => {
  await resetDb(db);
});

const zefixRows = [
  { ehra: 900, name: "Muster Haustechnik GmbH", purpose: "Sanitär- und Heizungsinstallationen", zip: "4500", city: "Solothurn", uid: "CHE111222333" },
  { ehra: 800, name: "Probe Informatik AG", purpose: "Entwicklung von Software", zip: "4600", city: "Olten", uid: "CHE444555666" },
  { ehra: 700, name: "Beispiel Transport AG", purpose: "Transporte und Logistik", zip: "2540", city: "Grenchen" },
  { ehra: 600, name: "Däster-Schild Stiftung", purpose: "Schreinerei und Holzbau", zip: "2540", city: "Grenchen" },
  { ehra: 500, name: "Bekannt Bau GmbH", purpose: "Hochbau und Umbau", zip: "4500", city: "Solothurn" },
  { ehra: 400, name: "Kaputt Metallbau AG", purpose: "Metallbau", zip: "4500", city: "Solothurn" },
];

function web(extra: Record<string, Route> = {}) {
  return fakeWeb({
    [LINDAS_ENDPOINT]: (init) => ({ body: String(init?.body ?? "").includes("2401") ? sparqlResult(zefixRows) : sparqlResult([]), type: "application/sparql-results+json" }),
    ...companySite({
      domain: "musterhaustechnik.ch", name: "Muster Haustechnik GmbH", zip: "4500", city: "Solothurn", uid: "CHE-111.222.333",
      services: "Wir planen Sanitär und Heizung für Neubau und Umbau.",
      team: "<p>Hans Muster</p><p>Geschäftsführer</p><p><a href='mailto:hans.muster@musterhaustechnik.ch'>hans.muster@musterhaustechnik.ch</a></p>",
    }),
    ...companySite({
      domain: "probeinformatik.ch", name: "Probe Informatik AG", zip: "4600", city: "Olten",
      services: "Softwareentwicklung, Cloud und IT-Support für KMU.",
      team: "<p>Lea Probe – Leiterin Marketing</p><p>marketing [at] probeinformatik [dot] ch</p><p>Tom Neu</p><p>tom.neu@probeinformatik.ch</p>",
    }),
    ...companySite({
      domain: "beispieltransport.ch", name: "Beispiel Transport AG", zip: "2540", city: "Grenchen",
      services: "Transporte und Logistik",
      team: "<p>Karl Ohnefunktion</p><p>karl.ohnefunktion@beispieltransport.ch</p>",
    }),
    ...companySite({
      domain: "bekanntbau.ch", name: "Bekannt Bau GmbH", zip: "4500", city: "Solothurn",
      services: "Umbau", team: "<p>Urs Bekannt, Inhaber</p><p>urs.bekannt@bekanntbau.ch</p>",
    }),
    "https://kaputtmetallbau.ch/": { throws: true },
    "https://www.kaputtmetallbau.ch/": { throws: true },
    ...extra,
  });
}

function master(extraRows: string[][] = []) {
  return [
    { title: "Kontakte", rows: [MASTER_HEADER, ["Urs Alt", "Inhaber", "Bekannt Bau GmbH", "Solothurn", "urs.alt@bekanntbau.ch", "", "", "", "", "", "", "", "", "", ""], ...extraRows] },
    { title: "Versandwelle", rows: [["Welle", "Person", "Organisation", "E-Mail"], ["W1", "X Y", "Andere AG", "x.y@andere.ch"]] },
  ];
}

async function runDay(ctx: PipelineContext) {
  const engine = new Engine(ctx, { workerId: "test", dailyHour: 0, exportDir: "", tickMs: 1, idleMs: 1, autoSchedule: false });
  await startOrResume(ctx, DAY, "test");
  await engine.drain(DAY);
  return engine;
}

test("vollständiger Nutzerablauf: starten → finden → verifizieren → Dubletten → Entwürfe → speichern → rücklesen → Rapport", async () => {
  const sheets = memorySheets(master());
  const ctx = context(db, web(), sheets);
  await runDay(ctx);

  const leads = await db.lead.findMany({ where: { day: DAY }, orderBy: { email: "asc" } });
  const verified = leads.filter((l) => l.verification === "VERIFIED");
  assert.deepEqual(verified.map((l) => l.email).sort(), ["hans.muster@musterhaustechnik.ch", "karl.ohnefunktion@beispieltransport.ch", "marketing@probeinformatik.ch"].sort());
  for (const lead of verified) {
    assert.equal(lead.contactStatus, CONTACT_STATUS);
    assert.ok(lead.subject.length > 20 && lead.body.includes("CHF 650"));
    assert.ok(lead.sourceUrl.startsWith("https://"));
    assert.equal(lead.sheetsState, "CONFIRMED");
  }
  const karl = verified.find((l) => l.email.startsWith("karl."));
  assert.match(karl?.verificationNote ?? "", /Funktion nicht veröffentlicht/, "Funktion «sofern vorhanden»: Lead gültig, Fehlen markiert");
  assert.equal(leads.filter((l) => l.verification === "OPEN").length, 0);

  const companies = await db.company.findMany();
  const byName = Object.fromEntries(companies.map((c) => [c.name, c]));
  assert.equal(byName["Däster-Schild Stiftung"].status, "EXCLUDED");
  assert.equal(byName["Bekannt Bau GmbH"].status, "DUPLICATE", "Firma aus Masterliste wird vor der Kontaktrecherche erkannt");
  assert.equal(byName["Kaputt Metallbau AG"].status, "NO_WEBSITE", "fehlerhafte Quelle bricht den Lauf nicht ab");

  const kontakte = sheets.tabs[0].rows;
  assert.equal(kontakte.length, 1 + 1 + 3, "genau drei neue Zeilen angehängt");
  const appended = kontakte.slice(2);
  assert.ok(appended.every((r) => r[10] === CONTACT_STATUS && r[11] && r[12]));

  const status = await dayStatus(db, DAY, { sheetsConfigured: true });
  assert.equal(status.verifiedNew, 3);
  assert.equal(status.sheetsConfirmed, 3);
  assert.equal(status.xlsxSaved, 3);
  assert.equal(status.shortfall, 97, "Fehlmenge wird ausgewiesen, nicht aufgefüllt");
  assert.equal(status.run?.status, "COMPLETED");
  const report = await db.dailyReport.findUnique({ where: { day: DAY } });
  assert.equal((report?.data as Record<string, number>)["Versendete E-Mails"], 0);
});

test("Doppelimport: Abbruch nach dem Schreiben führt beim Wiederanlauf nicht zu doppelten Zeilen", async () => {
  const sheets = memorySheets(master(), { failAppendAfterWrite: 1 });
  const ctx = context(db, web(), sheets);
  await runDay(ctx);
  // erster Block wurde geschrieben, Antwort ging verloren → Rücklesen bestätigt ohne neues Anhängen;
  // der nächste Sync hängt nur noch den angehaltenen Rest an.
  await handleSheetsSync(ctx, DAY);
  const before = sheets.tabs[0].rows.length;
  assert.equal(before, 1 + 1 + 3, "jede Recherche-ID genau einmal");
  await handleSheetsSync(ctx, DAY);
  await handleSheetsSync(ctx, DAY);
  assert.equal(sheets.tabs[0].rows.length, before, "erneuter Sync hängt nichts doppelt an");
  const markers = sheets.tabs[0].rows.map((r) => /Recherche-ID: (\w+)/.exec(r[14] ?? "")?.[1]).filter(Boolean);
  assert.equal(new Set(markers).size, markers.length);
  assert.equal(await db.lead.count({ where: { sheetsState: "CONFIRMED" } }), 3);
});

test("fehlender Schreibzugriff: 0 in Sheets, XLSX-Tagesdatei rückgelesen, Fehler mit Handlungsempfehlung", async () => {
  const sheets = memorySheets(master(), { readOnly: true });
  const ctx = context(db, web(), sheets);
  await runDay(ctx);
  const status = await dayStatus(db, DAY, { sheetsConfigured: true });
  assert.equal(status.sheetsConfirmed, 0);
  assert.equal(status.xlsxSaved, 3);
  const events = await db.runEvent.findMany({ where: { code: "SHEETS" } });
  assert.match(events[0].message, /HTTP 403/);
});

test("ohne Service-Konto: Recherche läuft, Speicherung nur als XLSX, Hinweis an Martin", async () => {
  const ctx = context(db, web(), null);
  await runDay(ctx);
  const status = await dayStatus(db, DAY, { sheetsConfigured: false });
  assert.equal(status.sheetsConfirmed, 0);
  assert.ok(status.verifiedNew >= 2);
  assert.ok(status.advice.some((a) => /Service-Konto/.test(a.action)));
});

test("transaktionssicherer Dublettenabgleich bei parallelen Workern", async () => {
  const company = await db.company.create({ data: { sourceKey: "zefix:1", source: "ZEFIX", sourceUrl: "https://x", name: "Para AG", nameNorm: "para", regionKey: "solothurn", industryKey: "it" } });
  const lead = (n: number) => ({
    researchId: `r${n}`, companyId: company.id, day: DAY, firstName: "Ana", lastName: "Para", role: "Inhaberin", organisation: "Para AG", place: "Solothurn",
    regionLabel: "Solothurn", industryKey: "it", email: `ana.para${n === 1 ? "" : ""}@para.ch`, website: "https://para.ch", sourceUrl: "https://para.ch/team", checkedAt: new Date(), verification: "VERIFIED", history: [],
  });
  const results = await Promise.all([
    admitLead(db, lead(1), { email: "ana.para@para.ch", organisation: "Para AG", person: "Ana Para" }),
    admitLead(db, { ...lead(2), email: "ana.para@para.ch" }, { email: "ana.para@para.ch", organisation: "Para AG", person: "Ana Para" }),
  ]);
  assert.equal(results.filter((r) => r.admitted).length, 1);
  assert.equal(await db.lead.count(), 1);
});

test("Wiederanlauf: abgestürzter Worker gibt seinen Job nach Lease-Ablauf frei", async () => {
  await enqueue(db, { key: "k1", type: "DEDUPE_SYNC", day: DAY, payload: {} });
  const t0 = Date.now() + 60_000;
  const first = await claim(db, "worker-a", { leaseMs: 1000, now: new Date(t0) });
  assert.ok(first);
  assert.equal(await claim(db, "worker-b", { now: new Date(t0 + 500) }), null, "gesperrt, solange Lease läuft");
  const recovered = await recoverExpired(db, new Date(t0 + 5000));
  assert.equal(recovered, 1);
  const second = await claim(db, "worker-b", { now: new Date(t0 + 6000) });
  assert.equal(second?.id, first.id);
  assert.equal(second?.attempts, 2);
  assert.equal(await enqueue(db, { key: "k1", type: "DEDUPE_SYNC", day: DAY, payload: {} }), false, "Idempotenzschlüssel verhindert Doppeljob");
});

test("Pause und Fortsetzen behalten denselben Lauf und den Checkpoint", async () => {
  const ctx = context(db, web(), null);
  await startOrResume(ctx, DAY, "test");
  await db.run.update({ where: { day: DAY }, data: { status: "PAUSED" } });
  const engine = new Engine(ctx, { workerId: "t", dailyHour: 0, exportDir: "", tickMs: 1, idleMs: 1, autoSchedule: false });
  // Systemjobs (Vorrat, Register) laufen weiter, Firmenrecherche wartet
  for (let i = 0; i < 5; i += 1) await engine.step("t", { types: ["POOL_PAGE", "DEDUPE_SYNC"] });
  assert.equal(await db.lead.count(), 0);
  await startOrResume(ctx, DAY, "test-fortsetzen");
  await engine.drain(DAY);
  assert.equal(await db.run.count(), 1);
  assert.ok((await db.lead.count({ where: { verification: "VERIFIED" } })) >= 2);
});

test("fehlerhafte Quelle: Zefix-Ausfall wird mit Backoff wiederholt, ohne Lauf abzubrechen", async () => {
  let calls = 0;
  const fetchImpl = fakeWeb({
    [LINDAS_ENDPOINT]: () => {
      calls += 1;
      return { status: 503, body: "down" };
    },
  });
  const ctx = context(db, fetchImpl, null);
  await runDay(ctx);
  const jobs = await db.job.findMany({ where: { type: "POOL_PAGE" } });
  assert.ok(jobs.every((j) => j.status === "QUEUED" || j.status === "DEAD"));
  assert.ok(jobs.some((j) => /HTTP 503/.test(j.lastError)));
  assert.ok(calls >= 2, "Retry innerhalb des Abrufs");
});

test("XLSX-Rücklesen erkennt nur vollständige Zeilen", async () => {
  const company = await db.company.create({ data: { sourceKey: "zefix:2", source: "ZEFIX", sourceUrl: "https://x", name: "Xl AG", nameNorm: "xl", regionKey: "olten", industryKey: "it" } });
  const lead = await db.lead.create({ data: { researchId: "abc", companyId: company.id, day: DAY, firstName: "Eva", lastName: "Xl", role: "Inhaberin", organisation: "Xl AG", place: "Olten", regionLabel: "Olten", industryKey: "it", email: "eva.xl@xl.ch", website: "https://xl.ch", sourceUrl: "https://xl.ch/team", checkedAt: new Date(), verification: "VERIFIED", history: [], subject: "Betreff", body: "Text" } });
  const buffer = await buildDayWorkbook([lead], { Test: 1 });
  assert.deepEqual(await readBackWorkbook(buffer, [lead]), ["abc"]);
  assert.deepEqual(await readBackWorkbook(buffer, [{ ...lead, body: "anders" }]), []);
});

test("automatische tägliche Ausführung startet den Lauf genau einmal pro Kalendertag", async () => {
  const ctx = context(db, web(), null);
  const engine = new Engine(ctx, { workerId: "t", dailyHour: 6, exportDir: "", tickMs: 1, idleMs: 1, autoSchedule: true });
  await engine.tick(new Date("2026-12-08T04:30:00Z")); // 05:30 Zürich: noch nicht
  assert.equal(await db.run.count(), 0);
  await engine.tick(new Date("2026-12-08T05:05:00Z")); // 06:05 Zürich
  await engine.tick(new Date("2026-12-08T05:06:00Z"));
  const runs = await db.run.findMany();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].day, "2026-12-08");
  assert.equal(runs[0].trigger, "zeitplan");
});

test("ohne Masterlisten-Abgleich keine Kontaktsuche, wenn Abgleich verlangt ist", async () => {
  const ctx = context(db, web(), null);
  ctx.config.requireMaster = true;
  await runDay(ctx);
  assert.equal(await db.lead.count(), 0);
  assert.ok((await db.company.count()) > 0, "Vorrat wird trotzdem aufgebaut");
  const run = await db.run.findUniqueOrThrow({ where: { day: DAY } });
  assert.equal(run.status, "PAUSED", "Lauf wartet auf den Abgleich statt mit Fehlmenge zu enden");
  assert.match(run.pausedReason, /Masterliste/);
});

test("Prüffall: ähnliche Firmenschreibweise wird nicht recherchiert, bis entschieden ist", async () => {
  const sheets = memorySheets(master([["Hans Alt", "Inhaber", "Muster Haustechnik Solothurn AG", "Solothurn", "hans.alt@alt-muster.ch", "", "", "", "", "", "", "", "", "", ""]]));
  const ctx = context(db, web(), sheets);
  await runDay(ctx);
  const company = await db.company.findFirstOrThrow({ where: { name: "Muster Haustechnik GmbH" } });
  assert.equal(company.status, "REVIEW");
  const cases = await openReviewCases(db);
  assert.equal(cases.length, 1);
  assert.equal(await db.lead.count({ where: { email: "hans.muster@musterhaustechnik.ch" } }), 0, "keine automatische Zusammenführung, kein Lead");
  assert.ok(await resolveReviewCase(db, cases[0].id, "NEW"));
  const after = await db.company.findUniqueOrThrow({ where: { id: company.id } });
  assert.equal(after.status, "POOL");
  assert.equal(after.reviewApproved, true);
  await startOrResume(ctx, DAY, "test");
  const engine = new Engine(ctx, { workerId: "t2", dailyHour: 0, exportDir: "", tickMs: 1, idleMs: 1, autoSchedule: false });
  await engine.drain(DAY);
  assert.equal(await db.lead.count({ where: { email: "hans.muster@musterhaustechnik.ch", verification: "VERIFIED" } }), 1, "nach Freigabe normal recherchiert");
  assert.equal(await resolveReviewCase(db, cases[0].id, "DUPLICATE"), false, "entschiedener Fall bleibt entschieden");
});

test("Freigaberegel: mehrere Ansprechpersonen je Firma nur, wenn eingestellt", async () => {
  const team = "<p>Hans Muster</p><p>Geschäftsführer</p><p>hans.muster@musterhaustechnik.ch</p><p>Rita Weber</p><p>Leiterin Verkauf</p><p>rita.weber@musterhaustechnik.ch</p>";
  const extra = companySite({ domain: "musterhaustechnik.ch", name: "Muster Haustechnik GmbH", zip: "4500", city: "Solothurn", uid: "CHE-111.222.333", services: "Wir planen Sanitär und Heizung für Neubau und Umbau.", team });
  await runDay(context(db, web(extra), null));
  assert.equal(await db.lead.count({ where: { organisation: "Muster Haustechnik GmbH", verification: "VERIFIED" } }), 1, "Standard: ein Kontakt je Firma");
  await resetDb(db);
  await saveSettings(db, { maxContactsPerCompany: 2 });
  await runDay(context(db, web(extra), null));
  const leads = await db.lead.findMany({ where: { organisation: "Muster Haustechnik GmbH", verification: "VERIFIED" } });
  assert.deepEqual(leads.map((l) => l.email).sort(), ["hans.muster@musterhaustechnik.ch", "rita.weber@musterhaustechnik.ch"]);
});

test("Kostenlimit: Lauf pausiert kontrolliert, Zwischenstand bleibt erhalten", async () => {
  const ctx = context(db, web(), null);
  await saveSettings(db, { costLimitDayChf: 1 });
  await startOrResume(ctx, DAY, "test");
  await addCost(ctx, DAY, 1.5, "Test-API");
  await planResearch(ctx, DAY);
  const run = await db.run.findUniqueOrThrow({ where: { day: DAY } });
  assert.equal(run.status, "PAUSED");
  assert.match(run.pausedReason, /Tageskostenlimit/);
  const status = await dayStatus(db, DAY, { sheetsConfigured: false });
  assert.ok(status.advice.some((a) => /kostenlimit/i.test(a.problem)));
  assert.equal(status.costChf, 1.5);
});

test("Regionalagenten: Planung verteilt Firmen abwechselnd auf die Regionen", async () => {
  const rows = [
    { ehra: 990, name: "Alpha Sanitär AG", purpose: "Sanitärinstallationen", zip: "4500", city: "Solothurn" },
    { ehra: 980, name: "Beta Sanitär AG", purpose: "Sanitärinstallationen", zip: "4501", city: "Solothurn" },
    { ehra: 970, name: "Gamma Sanitär AG", purpose: "Sanitärinstallationen", zip: "4600", city: "Olten" },
  ];
  const ctx = context(db, fakeWeb({ [LINDAS_ENDPOINT]: (init) => ({ body: String(init?.body ?? "").includes("2401") ? sparqlResult(rows) : sparqlResult([]), type: "application/sparql-results+json" }) }), null);
  await saveSettings(db, { dailyTarget: 1, industries: ["handwerk"], companiesPerLead: 2 });
  await startOrResume(ctx, DAY, "test");
  const engine = new Engine(ctx, { workerId: "t3", dailyHour: 0, exportDir: "", tickMs: 1, idleMs: 1, autoSchedule: false });
  for (let i = 0; i < 5; i += 1) await engine.step("sys", { types: ["POOL_PAGE", "DEDUPE_SYNC"] });
  await planResearch(ctx, DAY);
  const jobs = await db.job.findMany({ where: { type: "RESEARCH_COMPANY" } });
  assert.equal(jobs.length, 2);
  assert.deepEqual(jobs.map((j) => j.regionKey).sort(), ["olten", "solothurn"], "beide Regionen erhalten Arbeit");
  const claimedOlten = await claim(db, "agent-olten", { types: ["RESEARCH_COMPANY"], regionKey: "olten" });
  assert.equal(claimedOlten?.regionKey, "olten");
});

test("Nachtrags-Import: Datei einmal übernehmen, Register füllen, Nachträge separat, nicht als Leads zählen", async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Recherche Oktober");
  ws.addRow(["Person", "Organisation", "E-Mail", "Betreff", "E-Mail-Entwurf", "Quellen-URL"]);
  ws.addRow(["Hans Muster", "Muster Haustechnik GmbH", "hans.muster@musterhaustechnik.ch", "", "", ""]);
  ws.addRow(["Eva Alt", "Alt AG", "eva.alt@alt.ch", "Betreff", "Text", "https://alt.ch"]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const first = await importLegacyFile(db, buffer, "Recherche_Oktober.xlsx");
  assert.equal(first.duplicateFile, false);
  assert.equal(first.records, 2);
  assert.equal(first.gaps, 1);
  const again = await importLegacyFile(db, buffer, "Recherche_Oktober.xlsx");
  assert.equal(again.duplicateFile, true);
  await runDay(context(db, web(), null));
  const company = await db.company.findFirstOrThrow({ where: { name: "Muster Haustechnik GmbH" } });
  assert.equal(company.status, "DUPLICATE", "Firma aus historischer Datei gilt als bekannt");
  const status = await dayStatus(db, DAY, { sheetsConfigured: false });
  assert.equal(status.legacyGaps, 1);
  assert.ok(!(await db.lead.findMany({ where: { day: DAY, verification: "VERIFIED" } })).some((l) => l.email === "hans.muster@musterhaustechnik.ch"));
});

test("Masterabgleich wird nachgeholt, wenn der Schlüssel erst später gültig ist", async () => {
  const ctx = context(db, web(), null);
  ctx.config.requireMaster = true;
  await runDay(ctx);
  assert.equal((await db.run.findUniqueOrThrow({ where: { day: DAY } })).status, "PAUSED");
  ctx.sheets = memorySheets(master());
  await runDay(ctx);
  const run = await db.run.findUniqueOrThrow({ where: { day: DAY } });
  assert.equal((run.checkpoint as { masterSynced?: boolean }).masterSynced, true);
  assert.ok((await db.lead.count({ where: { verification: "VERIFIED" } })) > 0, "nach dem Abgleich wird recherchiert");
});

test("Nachqualifizierung: offene Verifikation ohne Funktion wird mit Entwurf zum Lead", async () => {
  const company = await db.company.create({ data: { sourceKey: "zefix:77", source: "ZEFIX", sourceUrl: "https://x", name: "Nach AG", nameNorm: "nach", regionKey: "olten", industryKey: "it", locality: "Olten", status: "NO_CONTACT" } });
  await db.lead.create({ data: { researchId: "rq1", companyId: company.id, day: DAY, firstName: "Mia", lastName: "Nach", role: "", organisation: "Nach AG", place: "Olten", regionLabel: "Olten und Gäu", regionKey: "olten", industryKey: "it", email: "mia.nach@nach.ch", website: "https://nach.ch", sourceUrl: "https://nach.ch/team", checkedAt: new Date(), verification: "OPEN", verificationNote: "Fehlt: Funktion", serviceHook: "Softwareentwicklung (belegt auf nach.ch)", history: [], sheetsState: "SKIPPED" } });
  const ctx = context(db, web(), null);
  await startOrResume(ctx, DAY, "test");
  const lead = await db.lead.findUniqueOrThrow({ where: { email: "mia.nach@nach.ch" } });
  assert.equal(lead.verification, "VERIFIED");
  assert.equal(lead.sheetsState, "PENDING");
  assert.ok(lead.body.startsWith("Guten Tag Mia Nach"));
  assert.ok(await db.dedupeKey.findFirst({ where: { kind: "EMAIL", value: "mia.nach@nach.ch" } }));
});

test("Branchenzuordnung v2: Vorrat wird einmal neu zugeordnet, recherchierte Firmen bleiben", async () => {
  const { reclassifyPool } = await import("../src/pipeline.js");
  const ctx = context(db, fakeWeb({}));
  const base = { source: "ZEFIX", sourceUrl: "https://example.org", uid: "", legalForm: "AG", street: "", zip: "4500", locality: "Solothurn", regionKey: "solothurn" };
  await db.company.createMany({
    data: [
      { ...base, sourceKey: "z:1", name: "Sonnenkraft AG", nameNorm: "sonnenkraft", purpose: "Planung und Montage von Photovoltaikanlagen", industryKey: "dienstleistung", status: "POOL" },
      { ...base, sourceKey: "z:2", name: "Beck AG", nameNorm: "beck", purpose: "Herstellung von Backwaren", industryKey: "", status: "OUT_OF_SCOPE", statusReason: "Branche aus Zefix-Zweck nicht zuordenbar." },
      { ...base, sourceKey: "z:3", name: "Solar Done AG", nameNorm: "solar done", purpose: "Planung von Photovoltaikanlagen", industryKey: "dienstleistung", status: "DONE" },
    ],
  });
  assert.equal(await reclassifyPool(ctx, DAY), 2);
  const rows = Object.fromEntries((await db.company.findMany()).map((c) => [c.sourceKey, c]));
  assert.equal(rows["z:1"].industryKey, "energie");
  assert.equal(rows["z:2"].industryKey, "lebensmittel");
  assert.equal(rows["z:2"].status, "POOL");
  assert.equal(rows["z:3"].industryKey, "dienstleistung");
  assert.equal(await reclassifyPool(ctx, DAY), 0, "nur einmal je Version");
});

test("Regel 24.12.2026: Leads mit französischsprachiger Website werden nachträglich ausgeschlossen", async () => {
  const { excludeFrenchLeads } = await import("../src/pipeline.js");
  const { FRENCH_HINT } = await import("../src/extract.js");
  const ctx = context(db, fakeWeb({}));
  const company = await db.company.create({ data: { sourceKey: "zefix:fr", source: "ZEFIX", sourceUrl: "https://x", name: "Novo Sàrl", nameNorm: "novo", regionKey: "biel", industryKey: "it", status: "DONE" } });
  const base = { companyId: company.id, day: DAY, firstName: "Luc", lastName: "Novo", role: "CEO", organisation: "Novo Sàrl", place: "Evilard", regionLabel: "Biel und Seeland", regionKey: "biel", industryKey: "it", website: "https://novo.ch", sourceUrl: "https://novo.ch/about", checkedAt: new Date(), history: [], subject: "Betreff", body: "Text" };
  await db.lead.create({ data: { ...base, researchId: "fr1", email: "luc@novo.ch", verification: "VERIFIED", verificationNote: `Adresse wörtlich; ${FRENCH_HINT}`, sheetsState: "PENDING" } });
  await db.lead.create({ data: { ...base, researchId: "de1", email: "eva@novo.ch", verification: "VERIFIED", verificationNote: "Adresse wörtlich", sheetsState: "PENDING" } });
  assert.equal(await excludeFrenchLeads(ctx, DAY), 1);
  const fr = await db.lead.findUniqueOrThrow({ where: { email: "luc@novo.ch" } });
  assert.equal(fr.verification, "EXCLUDED");
  assert.equal(fr.sheetsState, "SKIPPED");
  assert.equal((await db.lead.findUniqueOrThrow({ where: { email: "eva@novo.ch" } })).verification, "VERIFIED");
  assert.equal((await db.company.findUniqueOrThrow({ where: { id: company.id } })).status, "EXCLUDED");
  assert.equal(await excludeFrenchLeads(ctx, DAY), 0);
});
