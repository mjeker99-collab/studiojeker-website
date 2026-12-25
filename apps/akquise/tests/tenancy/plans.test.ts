/**
 * Abo-Rechte, KI-Guthaben und Kundenversand über die echte HTTP-Schnittstelle.
 * Gleiche Voraussetzungen wie http.test.ts, dazu INTERNAL_MAIL_TICK_TOKEN wie im Server.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { contactInput } from "../../lib/import";
import { defaultLimits } from "../../lib/product/limits";
import { as, BASE, confirm, type Json, Person } from "./client";

const db = new PrismaClient();
const run = randomUUID().slice(0, 8);
let anna: Person, beat: Person, eva: Person, paula: Person;
const velowerk = "test_velowerk";
const company = (body: object) => paula.ok("account/platform/company", body);
const limits = (start: object, more: object = {}) =>
  paula.ok("account/platform/limits", {
    ...defaultLimits, ...more,
    plans: { ...defaultLimits.plans, start: { ...defaultLimits.plans.start, ...start } },
  });
const me = async (p: Person) => (await p.get("account/me")).json;
/** Direkt in der Datenbank, im Kontext genau einer Firma. */
const inCompany = <T>(id: string, work: (tx: Json) => Promise<T>) =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.org', ${id}, true)`;
    return work(tx);
  });

before(async () => {
  [anna, beat, eva, paula] = await Promise.all(["Anna Beispiel", "Beat Muster", "Eva Probe", "Paula Plattform"].map(as));
  await company({ id: velowerk, plan: "start" });
});
after(async () => {
  await paula?.post("account/platform/limits", defaultLimits);
  await paula?.post("account/platform/company", { id: velowerk, plan: "start" });
  await db.$disconnect();
});

const contact = (name: string, domain = "versand") =>
  contactInput.parse({
    organisation: `Versandtest ${name} ${run}`, industry: "Test", region: "Test", salutation: "Frau",
    firstName: "Vera", lastName: `Muster${name}`, position: "", email: `${name}.${run}@${domain}.example`.toLowerCase(),
    website: "", sourceUrl: "https://example.com/quelle", verifiedAt: new Date().toISOString(), confidence: "VERIFIED",
    hook: "Die Firma baut laut Testdaten um.", service: "Beratung", legalCategory: "EXISTING_RELATIONSHIP", publicAuthority: false,
    newsletterConsent: false, newsletterEvidence: "", owner: "", notes: "",
  });
const chat = (seriesId: string, extra: object = {}) => ({
  seriesId, kind: "CHAT", message: "Schreibe einen kurzen Text.", contentId: null, requestKey: randomUUID(),
  referenceIds: [], referenceRights: true, referenceTransfer: true, confirmedCosts: true, ...extra,
});
const seriesOf = async (p: Person) => (await p.get("studio/state")).json.series[0].id as string;
const start = (p: Person, id: string) => p.post(`studio/run/${id}`, { confirmedCosts: true });

test("Passwortlose Anmeldung nur für erfundene Testfirmen, nie für Studiojeker", async () => {
  const { people, test: notice } = (await new Person().get("account/demo")).json;
  assert.equal(people.length, 4);
  for (const p of people) assert.match(p.company, /\(Test\)$/);
  assert.ok(notice);
  assert.equal((await new Person().post("account/demo", { id: "studiojeker" })).status, 404);
  assert.equal((await paula.get("site-cms/overview")).status, 403, "Testkonto erreicht Studiojeker-Bereiche");
});

test("Abo-Rechte gelten serverseitig und wechseln sofort mit dem Abo", async () => {
  const series = await seriesOf(eva);
  const closed: [string, unknown][] = [
    ["contacts", contact("Abo")], ["drafts", {}], ["legal", {}], ["mail-review/approve-and-plan", {}], ["mail-assistant/generate", {}],
    ["mail-schedule/start", {}], ["send", {}], ["hub/campaigns", {}], ["concepts", {}], ["hub/newsletter-manage/x", {}],
  ];
  for (const [path, body] of closed) {
    const r = await eva.post(path, body);
    assert.equal(r.status, 403, `${path}: ${r.text}`);
    assert.match(r.text, /ab Business/, path);
  }
  const image = await eva.post("studio/jobs", chat(series, { kind: "IMAGE" }));
  assert.ok(image.status >= 400, image.text);
  // Sperrliste und Stopp bleiben immer möglich.
  await eva.ok("suppression", { email: `stopp.${run}@versand.example`, reason: "Test" });
  await eva.ok("mail-schedule/pause", {});
  assert.deepEqual((await eva.get("state")).json.company.features.sort(), ["library", "social", "studio", "texts"]);
  await company({ id: velowerk, plan: "business" });
  assert.equal((await eva.post("contacts", contact("Abo"))).status, 200);
  await company({ id: velowerk, plan: "start" });
  assert.equal((await eva.post("contacts", contact("Abo2"))).status, 403);
  // Nach dem Wechsel zurück bleiben die Daten lesbar.
  assert.match((await eva.get("state")).text, new RegExp(`Versandtest Abo ${run}`));
});

test("Guthaben: Erfolg belastet einmal; doppelt, gleichzeitig oder fehlgeschlagen belastet nie zusätzlich", async () => {
  const series = await seriesOf(eva);
  const before = (await me(eva)).credits;
  const other = (await me(anna)).credits.used;
  await limits({ credits: before.used + 4 });
  const used = async () => (await me(eva)).credits.used - before.used;

  // Dieselbe Anfrage fünfmal gleichzeitig, danach fünfmal gleichzeitig gestartet.
  const same = chat(series);
  const created = await Promise.all(Array.from({ length: 5 }, () => eva.post("studio/jobs", same)));
  const ids = new Set(created.filter((r) => r.status === 200).map((r) => r.json.id));
  assert.equal(ids.size, 1);
  const id = [...ids][0] as string;
  const runs = await Promise.all(Array.from({ length: 5 }, () => start(eva, id)));
  assert.equal(runs.filter((r) => r.status === 200).length, 1);
  assert.equal(await used(), 1);
  assert.equal((await eva.post("studio/jobs", same)).status < 500, true);
  assert.equal(await used(), 1, "Wiederholung nach Erfolg belastet erneut");

  // Fehlgeschlagener Auftrag. Der Satz löst in der Testumgebung einen Fehler aus.
  const failing = await eva.ok("studio/jobs", chat(series, { message: "Simuliere einen Fehler." }));
  await start(eva, failing.id);
  const failedJob = (await eva.get(`studio/state?seriesId=${series}`)).json.jobs.find((j: Json) => j.id === failing.id);
  assert.equal(failedJob.status, "FAILED");
  assert.match(failedJob.error, /kein Guthaben belastet/);
  assert.equal(await used(), 1);
  assert.equal((await me(eva)).credits.failed, before.failed + 1);

  // Abgebrochener Auftrag gibt die Vormerkung zurück.
  const waiting = await eva.ok("studio/jobs", chat(series));
  assert.equal(await used(), 2);
  await eva.ok(`studio/reconcile/${waiting.id}`, {});
  assert.equal(await used(), 1);

  // Letztes Guthaben: Von mehreren verschiedenen Aufträgen kommt höchstens einer durch.
  await limits({ credits: before.used + 2 });
  const rush = await Promise.all(Array.from({ length: 4 }, () => eva.post("studio/jobs", chat(series))));
  const won = rush.filter((r) => r.status === 200);
  assert.equal(won.length, 1);
  await start(eva, won[0].json.id);
  assert.equal(await used(), 2);
  const empty = await eva.post("studio/jobs", chat(series));
  assert.equal(empty.status, 402);
  assert.match(empty.text, /KI-Guthaben reicht nicht/);

  // Zusatzguthaben gilt nur für diese Firma.
  await company({ id: velowerk, grant: { credits: 2, note: "Test" } });
  assert.equal((await me(eva)).credits.left, 2);
  assert.equal((await me(anna)).credits.used, other);
  assert.equal((await me(anna)).credits.extra, 0);

  // Die Kostengrenze stoppt auch mit vorhandenem Guthaben.
  await limits({ credits: 1000, costUsd: 0 });
  assert.match((await eva.post("studio/jobs", chat(series))).text, /Kostengrenze/);
  await limits({});
  assert.equal((await eva.post("account/platform/limits", defaultLimits)).status, 404);
  assert.equal((await anna.post("account/platform/company", { id: "test_alpenholz", grant: { credits: 9, note: "" } })).status, 404);
  const view = (await paula.get("account/platform")).json.companies.find((c: Json) => c.id === velowerk);
  assert.ok(view.usage.costUsd > 0 && view.usage.used >= 2);
});

test("Bild ab Business: höherer Preis, Datei gehört der Firma", async () => {
  await company({ id: velowerk, plan: "business" });
  const state = (await anna.get("studio/state")).json;
  const series = state.series[0].id;
  const contentId = (await anna.get(`studio/state?seriesId=${series}`)).json.series.find((s: Json) => s.id === series).contents[0].id;
  const before = (await me(anna)).credits;
  const item = (await anna.get("library/state")).json.items.find((i: Json) => i.kind === "IMAGE");
  const job = await anna.ok("studio/jobs", chat(series, { kind: "IMAGE", contentId, photoEdit: true, referenceIds: [item.assetId], message: "Heller machen." }));
  await anna.ok(`studio/run/${job.id}`, { confirmedCosts: true });
  const done = (await anna.get(`studio/state?seriesId=${series}`)).json.jobs.find((j: Json) => j.id === job.id);
  assert.equal(done.status, "SUCCEEDED", JSON.stringify(done).slice(0, 400));
  assert.equal((await me(anna)).credits.used - before.used, defaultLimits.cost.IMAGE_EDIT, "Mit Vorlage gilt der höhere Preis");
  assert.equal((await anna.get(`studio/assets/${done.result.assetId}`)).status, 200);
  assert.equal((await eva.get(`studio/assets/${done.result.assetId}`)).status, 404);
  await company({ id: velowerk, plan: "start" });
});

test("Noch nicht verfügbare Funktionen lehnt der Server ab, ohne Belastung", async () => {
  const used = (await me(anna)).credits.used;
  const document = {
    name: "Test", briefing: "Test", language: "de-CH", accent: "#00c5e8", style: "LIGHT", template: "EDITORIAL", footer: "",
    pages: [{ slug: "index", title: "Start", seoTitle: "", seoDescription: "", headline: "Test", intro: "Test", sections: [{ heading: "", body: "", layout: "TEXT", imageUrl: "", imageAssetId: null, imageAlt: "", ctaLabel: "", ctaUrl: "" }] }],
  };
  const site = await anna.ok("websites", { customerId: null, document });
  const assist = await anna.post(`websites/${site.id}/assist`, { version: 1, message: "Schreibe die Seite neu.", requestKey: randomUUID(), confirmedCosts: true, confirmedTransfer: true });
  assert.equal(assist.status, 403, assist.text);
  assert.match(assist.text, /noch nicht verfügbar/);
  const research = await anna.post("mail-assistant/generate", { requestKey: randomUUID(), mode: "RESEARCH", briefing: "Architekturbüros in der Region finden" });
  assert.equal(research.status, 403, research.text);
  assert.equal((await me(anna)).credits.used, used);
});

test("Preis je Aktion: angezeigt und belastet wird derselbe Wert", async () => {
  const { credits } = (await anna.get("account/credits")).json;
  assert.deepEqual(credits.cost, defaultLimits.cost);
  assert.deepEqual((await anna.get("state")).json.company.credits.cost, defaultLimits.cost);
  const several = await Promise.all([draftFor(anna, "serie1"), draftFor(anna, "serie2")]);
  const write = (items: Json[]) =>
    anna.ok("mail-assistant/generate", { requestKey: randomUUID(), mode: "WRITE", briefing: "Freundlich und kurz schreiben.", items: items.map(({ id, version }) => ({ id, version })) });
  await write(several.map((d) => d.item));
  const used = async () => (await anna.get("account/credits")).json.credits.used - credits.used;
  assert.equal(await used(), defaultLimits.cost.SERIES);
  await write([(await draftFor(anna, "einzeln")).item]);
  assert.equal(await used(), defaultLimits.cost.SERIES + defaultLimits.cost.TEXT);
});

test("Testzeitraum, Wechselwunsch, Kündigung und Ablauf", async () => {
  const owner = new Person();
  await owner.ok("account/register", { company: `Abo ${run} (Test)`, name: "Rosa Erfunden", email: `rosa-${run}@abo.example`, password: `Test-${randomUUID()}`, plan: "business" });
  let view = await me(owner);
  assert.equal(view.confirmed, false);
  assert.match(view.subscription.problem, /bestätige zuerst/);
  assert.equal((await owner.post("customers", {})).status, 402);
  assert.equal((await owner.post("account/team/invite", { email: `x-${run}@abo.example`, role: "MEMBER" })).status, 402);
  await confirm(owner);
  view = await me(owner);
  assert.equal(view.subscription.problem, null);
  assert.equal(view.subscription.state, "TRIAL");
  assert.equal(view.credits.total, defaultLimits.trial.credits);
  await owner.ok("account/plan", { type: "PLAN", plan: "start" });
  assert.equal((await beat.post("account/plan", { type: "CANCEL" })).status, 403);
  assert.equal((await me(owner)).plan.id, "business", "Wunsch ändert das Abo ohne Bestätigung");
  const id = view.company.id;
  await company({ id, request: "ACCEPT" });
  view = await me(owner);
  assert.deepEqual([view.plan.id, view.subscription.state, view.subscription.request], ["start", "ACTIVE", null]);
  assert.equal((await anna.post("account/plan", { type: "PLAN", plan: "start" })).status, 409, "Zwei aktive Benutzer passen nicht in Start");
  await owner.ok("account/plan", { type: "CANCEL" });
  await company({ id, request: "ACCEPT" });
  view = await me(owner);
  assert.equal(view.subscription.state, "CANCELED");
  assert.equal(view.subscription.problem, null, "bis Monatsende nutzbar");
  await inCompany(id, (tx) => tx.studioOrganization.update({ where: { id }, data: { endsAt: new Date(Date.now() - 1000) } }));
  assert.equal((await owner.get("state")).status, 200);
  const blocked = await owner.post("customers", { name: "X", website: "", contactName: "", contactEmail: "", notes: "", status: "ACTIVE" });
  assert.equal(blocked.status, 402, blocked.text);
  await owner.ok("suppression", { email: `ende.${run}@versand.example`, reason: "Test" });
});

test("Website auswerten: nur mit Zustimmung, Vorschläge überschreiben nichts", async () => {
  assert.equal((await eva.post("account/company/research", { requestKey: randomUUID(), website: "velowerk.example" })).status, 400);
  const used = (await me(eva)).credits.used;
  const r = await eva.ok("account/company/research", { requestKey: randomUUID(), website: "velowerk.example", consent: true });
  assert.match(r.knowledge.offers, /E-Bikes/);
  assert.equal((await me(eva)).credits.used - used, defaultLimits.cost.RESEARCH);
});

// ---- Kundenversand ----

async function draftFor(p: Person, name: string, domain?: string) {
  const input = contact(name, domain);
  await p.ok("contacts", input);
  const state = async () => (await p.get("state")).json;
  const c = (await state()).contacts.find((x: Json) => x.email === input.email);
  await p.ok("legal", { contactId: c.id, revision: c.revision, allowed: true, rationale: "Bestehende Beziehung laut Testdaten.", procurementReviewed: false });
  await p.ok("drafts", { contactId: c.id });
  const d = (await state()).drafts.find((x: Json) => x.contactId === c.id);
  const version = d.versions.find((v: Json) => v.version === d.version);
  return { contactId: c.id, email: input.email, item: { id: d.id, version: d.version, hash: version.hash, contactRevision: version.contactRevision } };
}
const plan = (p: Person, items: Json[], extra: object = { mode: "immediate" }) =>
  p.post("mail-review/approve-and-plan", { items, read: true, confirmDispatch: true, ...extra });
const mailbox = async (p: Person): Promise<Json[]> => (await p.get("account/sender/mailbox")).json.mails;
const to = async (p: Person, email: string) => (await mailbox(p)).filter((m) => m.recipient === email);
const tick = () =>
  fetch(`${BASE}/api/internal/mail-tick`, { method: "POST", headers: { authorization: `Bearer ${process.env.INTERNAL_MAIL_TICK_TOKEN}` } });
/** Abstand zwischen zwei Mails überspringen; alles andere bleibt wie im Betrieb. */
const skipGap = (id: string) =>
  inCompany(id, (tx) => tx.mailSchedule.updateMany({ where: { id }, data: { lastClaimAt: new Date(Date.now() - 3600000) } }));

test("Versand: Kontakt bis Testpostfach, eigener Absender, eigene Signatur, eigener Verlauf", async () => {
  await company({ id: velowerk, plan: "business" });
  const [a, e] = [await draftFor(anna, "gleich"), await draftFor(eva, "gleich")];
  assert.equal(a.email, e.email);
  assert.ok((await anna.post("send", { draftId: a.item.id, version: 1, confirmDispatch: true })).status >= 400, "Versand ohne Freigabe");
  assert.equal((await plan(beat, [a.item])).status, 403, "Mitarbeit löst Versand aus");
  await Promise.all(["test_alpenholz", velowerk].map(skipGap));
  const [sentA, sentE] = await Promise.all([plan(anna, [a.item]), plan(eva, [e.item])]);
  assert.equal(sentA.json.summary?.started, 1, sentA.text);
  assert.equal(sentE.json.summary?.started, 1, sentE.text);
  const [[mailA], [mailE]] = [await to(anna, a.email), await to(eva, e.email)];
  assert.match(mailA.body, /Alpenholz Schreinerei/);
  assert.match(mailA.body, /anna@alpenholz\.example/);
  assert.match(mailA.body, /\/abmelden\?t=/);
  assert.doesNotMatch(mailA.body, /Velowerk|Studiojeker|Nora/i);
  assert.match(mailE.body, /Velowerk/);
  assert.doesNotMatch(mailE.body, /Alpenholz|Studiojeker|Nora/i);
  const history = (await anna.get("state")).json.deliveries.filter((d: Json) => d.recipient === a.email);
  assert.equal(history.length, 1);
  assert.equal(history[0].status, "SENT");
  assert.match(history[0].messageId, /@alpenholz\.example>$/);
  assert.ok(!(await eva.get("state")).text.includes(a.item.id));
});

test("Kein Doppelversand: Wiederholung, gleichzeitige Aufrufe und parallele Hintergrundläufe", async () => {
  const d = await draftFor(anna, "doppelt");
  await skipGap("test_alpenholz");
  await Promise.all(Array.from({ length: 4 }, () => plan(anna, [d.item])));
  await skipGap("test_alpenholz");
  await Promise.all([tick(), tick(), tick()]);
  await anna.post("send", { draftId: d.item.id, version: d.item.version, confirmDispatch: true });
  assert.equal((await to(anna, d.email)).length, 1);
});

test("Hintergrundlauf: jede Firma verarbeitet nur ihre eigene Warteschlange, der Versandstopp wirkt nur für sie", async () => {
  const later = { mode: "scheduled", localDate: "2099-01-04", localTime: "09:00" };
  const [a, e] = [await draftFor(anna, "tick", "a"), await draftFor(eva, "tick", "e")];
  assert.equal((await plan(anna, [a.item], later)).status, 200);
  assert.equal((await plan(eva, [e.item], later)).status, 200);
  assert.ok(!(await eva.get("mail-schedule")).text.includes(a.item.id));
  for (const [id, draftId] of [["test_alpenholz", a.item.id], [velowerk, e.item.id]] as const) {
    await skipGap(id);
    await inCompany(id, (tx) => tx.mailQueueItem.updateMany({ where: { draftId }, data: { sendAfter: new Date(Date.now() - 1000) } }));
  }
  await beat.ok("account/sender/pause", { paused: true });
  assert.equal((await beat.post("account/sender/pause", { paused: false })).status, 403);
  assert.equal((await fetch(`${BASE}/api/internal/mail-tick`, { method: "POST" })).status, 401);
  assert.equal((await tick()).status, 200);
  assert.equal((await to(anna, a.email)).length, 0, "Versandstopp missachtet");
  assert.equal((await to(eva, e.email)).length, 1);
  assert.match((await plan(anna, [(await draftFor(anna, "stopp")).item])).text, /ausgeschaltet/);
  await anna.ok("account/sender/pause", { paused: false });
  await skipGap("test_alpenholz");
  await tick();
  assert.equal((await to(anna, a.email)).length, 1, "Nach dem Stopp geht die wartende Mail hinaus");
});

test("Abmelden: persönlicher Link, nur für die eigene Firma, nicht durch blosses Öffnen", async () => {
  const [a] = [await draftFor(anna, "abmelden")];
  await skipGap("test_alpenholz");
  await plan(anna, [a.item]);
  const link = /https?:\/\/\S+\/abmelden\?t=(\S+)/.exec((await to(anna, a.email))[0].body)!;
  const blocked = async (p: Person) => (await p.get("state")).json.suppressions.some((s: Json) => s.email === a.email);
  assert.equal((await fetch(`${BASE}/abmelden?t=${link[1]}`)).status, 200);
  assert.equal(await blocked(anna), false, "Öffnen allein meldet ab");
  const post = (t: string) => fetch(`${BASE}/api/abmelden?t=${t}`, { method: "POST" });
  assert.equal((await post(link[1].slice(0, -6) + "AAAAAA")).status, 404);
  const done = await post(link[1]);
  assert.equal(done.status, 200);
  assert.deepEqual(await done.json(), { company: "Alpenholz Schreinerei (Test)" });
  assert.equal(await blocked(anna), true);
  assert.equal(await blocked(eva), false);
  assert.ok((await anna.post("drafts", { contactId: a.contactId })).status >= 400, "Neuer Entwurf trotz Abmeldung");
});

test("Bilder in Mails: nur eigene Dateien", async () => {
  const own = (await anna.get("library/state")).json.items.find((i: Json) => i.kind === "IMAGE").assetId;
  for (const [person, id, ok] of [[anna, "test_alpenholz", true], [eva, velowerk, false]] as const) {
    const d = await draftFor(person, ok ? "bild" : "fremdbild");
    const state = (await person.get("state")).json;
    const v = state.drafts.find((x: Json) => x.id === d.item.id).versions[0];
    const edited = await person.post(`drafts/${d.item.id}`, { version: v.version, recipient: v.recipient, subject: v.subject, body: `${v.body}\n\n![Bild](/api/studio/assets/${own})` });
    const next = (await person.get("state")).json.drafts.find((x: Json) => x.id === d.item.id);
    const version = next.versions.find((x: Json) => x.version === next.version);
    await skipGap(id);
    if (edited.status < 300) await plan(person, [{ id: next.id, version: next.version, hash: version.hash, contactRevision: version.contactRevision }]);
    const mails = await to(person, d.email);
    if (ok) assert.match(mails[0]?.body ?? edited.text, /Anhänge: /);
    else assert.equal(mails.length, 0, "Fremdes Bild wurde versandt");
  }
});

test("Absender: Bestätigung per Code, keine fremde Adresse, falsche Codes sperren", async () => {
  assert.equal((await beat.post("account/sender", { address: "beat@alpenholz.example" })).status, 403);
  assert.equal((await eva.post("account/sender", { address: "njeker@studiojeker.ch" })).status, 400);
  await eva.ok("account/sender", { address: "post@velowerk.example" });
  const d = await draftFor(eva, "absender");
  assert.match((await plan(eva, [d.item])).text, /ausgeschaltet/, "Versand mit unbestätigtem Absender");
  const code = /lautet (\d{6})/.exec((await to(eva, "post@velowerk.example"))[0].body)![1];
  const wrong = code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await eva.post("account/sender/confirm", { code: wrong })).status, 400);
  assert.equal((await eva.post("account/sender/confirm", { code })).status, 410, "Nach fünf Fehlversuchen gilt auch der richtige Code nicht mehr");
  await eva.ok("account/sender", { address: "eva@velowerk.example" });
  const fresh = /lautet (\d{6})/.exec((await to(eva, "eva@velowerk.example"))[0].body)![1];
  await eva.ok("account/sender/confirm", { code: fresh });
  assert.equal((await me(eva)).mail.sender.status, "VERIFIED");
  assert.equal((await me(anna)).mail.sender.address, "anna@alpenholz.example");
});
