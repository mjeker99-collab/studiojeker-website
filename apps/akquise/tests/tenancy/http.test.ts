/**
 * Trennung zweier Firmen über die echte HTTP-Schnittstelle und direkt in der
 * Datenbank. Benötigt eine laufende Testumgebung mit den erfundenen Testfirmen:
 * TENANCY_BASE_URL, TENANCY_ORIGIN (Standard: BASE_URL) und DATABASE_URL.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { contactInput } from "../../lib/import";
import { emptyConcept } from "../../lib/concepts/input";
import { totpCode, totpStep } from "../../lib/tenancy/crypto";

const BASE = process.env.TENANCY_BASE_URL ?? "http://localhost:3100";
const ORIGIN = process.env.TENANCY_ORIGIN ?? BASE;
const db = new PrismaClient();
after(() => db.$disconnect());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
// Own address per run: registrations are limited per address and hour.
const address = `test-${randomUUID()}`;
class Person {
  cookie = "";
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`${BASE}/api/${path}`, {
      method,
      redirect: "manual",
      headers: {
        "x-forwarded-for": address,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(method === "GET" ? {} : { origin: ORIGIN, "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0];
    const text = await response.text();
    let json: Json = {};
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, text, json };
  }
  get = (path: string) => this.call("GET", path);
  post = (path: string, body: unknown = {}) => this.call("POST", path, body);
  async ok(path: string, body: unknown = {}) {
    const r = await this.post(path, body);
    assert.ok(r.status < 300, `${path}: ${r.status} ${r.text.slice(0, 300)}`);
    return r.json;
  }
}
async function as(name: string) {
  const person = new Person();
  const { people } = (await person.get("account/demo")).json;
  const id = people.find((p: { name: string }) => p.name === name).id;
  await person.ok("account/demo", { id });
  return person;
}
const nobody = new Person();
let anna: Person, beat: Person, eva: Person, paula: Person;
/** Eindeutiger Text, der nur in Daten der Firma Alpenholz vorkommt. */
const secret = `GEHEIM-ALPENHOLZ-${randomUUID()}`;
const run = randomUUID().slice(0, 8);
const id: Record<string, string> = {};
const document = (name: string, imageAssetId: string | null = null) => ({
  name,
  briefing: secret,
  language: "de-CH",
  accent: "#00c5e8",
  style: "LIGHT",
  template: "EDITORIAL",
  footer: "",
  pages: [
    {
      slug: "index", title: "Start", seoTitle: "", seoDescription: "", headline: name, intro: secret,
      sections: [{ heading: "", body: "", layout: "TEXT", imageUrl: "", imageAssetId, imageAlt: imageAssetId ? "Bild" : "", ctaLabel: "", ctaUrl: "" }],
    },
  ],
});
const contact = (suffix: string) =>
  contactInput.parse({
    organisation: `Trennungstest ${suffix}`, industry: "Test", region: "Test", salutation: "Frau",
    firstName: "Test", lastName: `Person ${suffix}`, position: "", email: `person.${suffix}@trennung.example`,
    website: "", sourceUrl: "https://example.com/quelle", verifiedAt: new Date().toISOString(), confidence: "VERIFIED",
    hook: secret, service: "Test", legalCategory: "EXISTING_RELATIONSHIP", publicAuthority: false,
    newsletterConsent: false, newsletterEvidence: "", owner: "", notes: secret,
  });
const chat = (seriesId: string, extra: object = {}) => ({
  seriesId, kind: "CHAT", message: "Schreibe einen kurzen Text.", contentId: null, requestKey: randomUUID(),
  referenceIds: [], referenceRights: true, referenceTransfer: true, confirmedCosts: true, ...extra,
});
const customer = (name: string) => ({
  name, website: "", contactName: "", contactEmail: "", notes: secret, status: "ACTIVE",
});

before(async () => {
  [anna, beat, eva, paula] = await Promise.all(["Anna Beispiel", "Beat Muster", "Eva Probe", "Paula Plattform"].map(as));
  id.user = (await anna.get("account/me")).json.me.id;
  id.contact = (await anna.ok("contacts", contact(run))).id;
  id.contact ??= (await anna.get("state")).json.contacts.find((c: Json) => c.email === `person.${run}@trennung.example`).id;
  await anna.ok("legal", { contactId: id.contact, revision: 1, allowed: true, rationale: `Geprüft im Trennungstest. ${secret}`, procurementReviewed: false });
  await anna.ok("drafts", { contactId: id.contact });
  id.draft = (await anna.get("state")).json.drafts.find((d: Json) => d.contactId === id.contact).id;
  id.customer = (await anna.ok("customers", customer(`Kunde ${run}`))).id;
  const campaign = { customerId: id.customer, title: `Kampagne ${run}`, goal: secret, audience: "Test", ownerId: id.user, startsAt: "2027-02-01T08:00:00Z", endsAt: "2027-03-01T08:00:00Z" };
  await anna.ok("hub/campaigns", campaign);
  id.campaign = (await anna.get("hub/state")).json.campaigns.find((c: Json) => c.title === campaign.title).id;
  id.website = (await anna.ok("websites", { customerId: id.customer, document: document(`Website ${run}`) })).id;
  id.concept = (await anna.ok("concepts", { ...emptyConcept, title: `Konzept ${run}`, briefing: secret })).id;
  await anna.ok("library/folder", { name: `Ordner ${run}`, parentId: null, customerId: id.customer, projectId: null });
  const library = (await anna.get("library/state")).json;
  id.folder = library.folders.find((f: Json) => f.name === `Ordner ${run}`).id;
  const image = library.items.find((i: Json) => i.kind === "IMAGE");
  id.item = image.id;
  id.asset = image.assetId;
  id.projectDraft = (await anna.ok("project-drafts", { area: "Content-Editor", title: `Zwischenstand ${run}`, payload: { text: secret } })).id;
  id.series = (await anna.get("studio/state")).json.series[0].id;
  const job = await anna.ok("studio/jobs", chat(id.series, { message: secret }));
  id.job = job.id;
  await anna.ok(`studio/run/${id.job}`, { confirmedCosts: true });
  for (const [key, value] of Object.entries(id)) assert.ok(value, `Vorbereitung ohne ${key}`);
});

/** Fingerabdruck aller Zeilen einer Firma, direkt aus der Datenbank gelesen. */
async function fingerprint(org: string) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.org', ${org}, true)`;
    const tables = await tx.$queryRaw<{ t: string }[]>`
      SELECT c.relname::text AS t FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'organizationId'
      WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace AND c.relname NOT IN ('Session', 'Audit') ORDER BY 1`;
    const result: Record<string, string> = {};
    for (const { t } of tables)
      result[t] = (await tx.$queryRawUnsafe<{ h: string }[]>(
        `SELECT count(*) || ':' || coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') AS h FROM "${t}" x`,
      ))[0].h;
    return result;
  }, { timeout: 20000 });
}

test("Ohne Anmeldung gibt keine Schnittstelle Daten heraus", async () => {
  for (const path of ["state", "dashboard", "library/state", "studio/state", "hub/state", "customers/state", "concepts", "websites", "mail-schedule", "mail-assistant/history", `studio/assets/${id.asset}`, `websites/${id.website}`, `concepts/${id.concept}`, "account/me", "account/platform", "lead-research/status", "integrations/gpt/status"])
    assert.equal((await nobody.get(path)).status, 401, path);
  for (const path of ["contacts", "drafts", "studio/jobs", "account/company", "account/team/invite", "send"])
    assert.equal((await nobody.post(path)).status, 401, path);
});

test("Kein Lesezugriff auf Daten der anderen Firma", async () => {
  const paths = ["state", "dashboard", "library/state", "studio/state", `studio/state?seriesId=${id.series}`, "hub/state", "customers/state", "concepts", "websites", "mail-schedule", "mail-assistant/history", "project-drafts?area=Content-Editor", "account/me", "social/status", "drive/status"];
  for (const path of paths) {
    const own = await anna.get(path);
    const foreign = await eva.get(path);
    assert.equal(own.status, 200, path);
    assert.equal(foreign.status, 200, path);
    assert.ok(!foreign.text.includes(secret), `${path} enthält fremde Inhalte`);
    assert.ok(!/alpenholz/i.test(foreign.text), `${path} nennt die andere Firma`);
    for (const [key, value] of Object.entries(id))
      assert.ok(!foreign.text.includes(value), `${path} enthält ${key} der anderen Firma`);
  }
  // Gegenprobe: Der Suchtext ist in den eigenen Antworten wirklich vorhanden.
  assert.ok((await anna.get("state")).text.includes(secret));
  assert.ok((await anna.get("studio/state")).text.includes(secret));
  for (const path of [`studio/assets/${id.asset}`, `websites/${id.website}`, `websites/${id.website}/export?version=1`, `websites/${id.website}/version?version=1`, `concepts/${id.concept}`, `concepts/${id.concept}/docx?version=1`, `concepts/${id.concept}/print?version=1`, `project-drafts/${id.projectDraft}?area=Content-Editor`]) {
    const foreign = await eva.get(path);
    assert.ok([403, 404].includes(foreign.status), `${path}: ${foreign.status}`);
    assert.ok(!foreign.text.includes(secret));
    assert.equal((await anna.get(path)).status, 200, `Gegenprobe ${path}`);
  }
});

test("Fremde Kennungen in direkten Aufrufen ändern nichts; dieselben Aufrufe gelingen der eigenen Firma", async () => {
  const state = (await anna.get("state")).json;
  const c = state.contacts.find((x: Json) => x.id === id.contact);
  const d = state.drafts.find((x: Json) => x.id === id.draft);
  const library = (await anna.get("library/state")).json;
  const item = library.items.find((x: Json) => x.id === id.item);
  const folder = library.folders.find((x: Json) => x.id === id.folder);
  const own = (await anna.get("customers/state")).json as unknown as Json[];
  const k = own.find((x) => x.id === id.customer)!;
  const campaign = { customerId: id.customer, title: `Kampagne ${run}`, goal: secret, audience: "Neu", ownerId: id.user, startsAt: "2027-02-01T08:00:00Z", endsAt: "2027-03-01T08:00:00Z" };
  const itemBody = { id: id.item, revision: item.revision, kind: item.kind, title: "Umbenannt", description: "", source: "", rights: item.rights, tags: [], campaignId: null, folderId: null, text: "", url: "", thumbnailAssetId: null };
  // Reihenfolge so, dass jeder Aufruf danach für Anna gültig ist.
  const calls: [string, unknown][] = [
    [`contacts/${id.contact}`, { revision: c.revision, contact: contact(run) }],
    [`hub/campaigns/${id.campaign}`, { version: 1, data: campaign }],
    [`customers/${id.customer}`, { revision: k.revision, data: customer(`Kunde ${run}`) }],
    [`hub/draft-plan/${id.draft}`, { version: d.planningRevision, campaignId: id.campaign, ownerId: id.user, scheduledAt: null }],
    [`websites/${id.website}`, { version: 1, document: document(`Website ${run}`, id.asset) }],
    [`websites/${id.website}/restore`, { version: 2, restoreVersion: 1 }],
    [`concepts/${id.concept}`, { version: 1, data: { ...emptyConcept, title: `Konzept ${run}`, briefing: secret, campaignId: null } }],
    [`project-drafts/${id.projectDraft}`, { area: "Content-Editor", title: "Neu", revision: 1, payload: { text: secret } }],
    ["library/item", itemBody],
    ["library/move", { items: [{ id: id.item, revision: item.revision + 1 }], folderId: id.folder }],
    ["library/folder", { id: id.folder, revision: folder.revision, name: `Neu ${run}`, parentId: null, customerId: id.customer, projectId: null }],
    ["studio/jobs", chat(id.series)],
    [`contacts/${id.contact}/reply`, { revision: c.revision + 1, outcome: "INTERESTED" }],
  ];
  const before = await fingerprint("test_alpenholz");
  for (const [path, body] of calls) {
    const r = await eva.post(path, body);
    assert.ok(r.status >= 400 && r.status < 500, `${path}: ${r.status} ${r.text.slice(0, 200)}`);
    assert.ok(!r.text.includes(secret), path);
  }
  for (const [path, body] of [
    ["drafts", { contactId: id.contact }],
    ["legal", { contactId: id.contact, revision: c.revision, allowed: true, rationale: "Versuch aus der anderen Firma", procurementReviewed: false }],
    [`drafts/${id.draft}`, { version: 1, recipient: c.email, subject: "Fremd", body: "Fremd" }],
    [`review/${id.draft}`, { version: 1, decision: "APPROVED", read: true }],
    ["simulate", { draftId: id.draft, version: 1 }],
    [`contacts/${id.contact}/archive`, { revision: c.revision, confirmed: true, archived: true }],
    [`contacts/${id.contact}/delete`, { revision: c.revision, confirmed: true }],
    ["library/trash", { id: id.item, revision: item.revision, type: "item", restore: false }],
    [`studio/run/${id.job}`, { confirmedCosts: true }],
    [`studio/apply/${id.job}`, {}],
    [`studio/reconcile/${id.job}`, {}],
    [`studio/series/${id.series}/assignment`, { customerId: null, campaignId: null }],
    ["hub/newsletter-video", { assetId: id.asset }],
    ["account/team/user", { id: id.user, active: false }],
  ] as [string, unknown][]) {
    const r = await eva.post(path, body);
    assert.ok(r.status >= 400 && r.status < 500, `${path}: ${r.status} ${r.text.slice(0, 200)}`);
  }
  assert.deepEqual(await fingerprint("test_alpenholz"), before, "Daten der Firma Alpenholz wurden verändert");
  for (const [path, body] of calls) {
    const result = await anna.ok(path, body);
    if (path === "studio/jobs")
      await anna.ok(`studio/run/${result.id}`, { confirmedCosts: true });
  }
});

test("Eigene Einträge lassen sich nicht mit fremden Datensätzen verknüpfen", async () => {
  const me = (await eva.get("account/me")).json.me.id;
  const before = await fingerprint("test_velowerk");
  for (const [path, body] of [
    ["hub/campaigns", { customerId: id.customer, title: "Fremder Kunde", goal: "x", audience: "x", ownerId: me, startsAt: "2027-02-01T08:00:00Z", endsAt: "2027-03-01T08:00:00Z" }],
    ["hub/campaigns", { customerId: null, title: "Fremde Person", goal: "x", audience: "x", ownerId: id.user, startsAt: "2027-02-01T08:00:00Z", endsAt: "2027-03-01T08:00:00Z" }],
    ["websites", { customerId: id.customer, document: document("Fremder Kunde") }],
    ["websites", { customerId: null, document: document("Fremdes Bild", id.asset) }],
    ["concepts", { ...emptyConcept, title: "Fremd", customerId: id.customer }],
    ["library/folder", { name: "Fremd", parentId: id.folder, customerId: null, projectId: null }],
    ["library/folder", { name: "Fremd", parentId: null, customerId: id.customer, projectId: null }],
    ["library/item", { kind: "TEXT", title: "Fremd", description: "", source: "", rights: "", tags: [], campaignId: id.campaign, folderId: null, text: "", url: "", thumbnailAssetId: null }],
  ] as [string, unknown][]) {
    const r = await eva.post(path, body);
    assert.ok(r.status >= 400, `${path}: ${r.status} ${r.text.slice(0, 200)}`);
  }
  assert.deepEqual(await fingerprint("test_velowerk"), before);
});

test("Firma lässt sich nicht über Anfrage, Kopfzeilen oder Abfrageparameter wählen", async () => {
  for (const name of ["x-organization-id", "x-tenant"]) {
    const headers = { [name]: "test_alpenholz" };
    const r = await eva.call("GET", "state?organizationId=test_alpenholz", undefined, headers);
    assert.ok(!r.text.includes(secret));
  }
  const forged = await eva.post("contacts", { ...contact(`fremd${run}`), organizationId: "test_alpenholz" });
  assert.equal(forged.status, 400);
  assert.equal((await eva.call("POST", "contacts", contact("x"), { origin: "https://fremd.example" })).status, 403);
});

test("Akquise: gleicher Kontakt in beiden Firmen, Sperrlisten bleiben getrennt", async () => {
  const shared = contact(`gleich${run}`);
  await anna.ok("contacts", shared);
  await eva.ok("contacts", { ...shared, notes: "Eigene Notiz Velowerk", hook: "Eigener Anknüpfungspunkt Velowerk" });
  await anna.ok("suppression", { email: shared.email, reason: "Widerspruch bei Alpenholz" });
  const [a, e] = await Promise.all([anna.get("state"), eva.get("state")]);
  const find = (s: Json) => s.contacts.find((c: Json) => c.email === shared.email);
  assert.equal(find(a.json).suppressed, true);
  assert.equal(find(e.json).suppressed, false);
  assert.ok(!e.text.includes("Widerspruch bei Alpenholz"));
  // Mailtext und Signatur stammen aus dem eigenen Profil, nie von Studiojeker.
  const own = find(e.json);
  await eva.ok("legal", { contactId: own.id, revision: own.revision, allowed: true, rationale: "Geprüft im Trennungstest.", procurementReviewed: false });
  await eva.ok("drafts", { contactId: own.id });
  const state = await eva.get("state");
  const draft = state.json.drafts.find((d: Json) => d.contactId === own.id);
  assert.match(draft.versions[0].body, /Eva Probe von Velowerk Seefeld/);
  assert.match(draft.versions[0].body, /E-Bikes/);
  assert.doesNotMatch(state.text, /Nora|Jeker|Alpenholz|Massivholz/);
  await eva.ok(`review/${draft.id}`, { version: draft.versions[0].version, decision: "APPROVED", read: true });
});

test("KI-Kontext: jede Firma arbeitet nur mit ihrem eigenen Profil, auch gleichzeitig", async () => {
  const seriesOf = async (p: Person) => (await p.get("studio/state")).json.series[0].id as string;
  const [a, e] = [await seriesOf(anna), await seriesOf(eva)];
  const ask = async (p: Person, series: string) => {
    const job = await p.ok("studio/jobs", chat(series));
    await p.ok(`studio/run/${job.id}`, { confirmedCosts: true });
    const state = (await p.get(`studio/state?seriesId=${series}`)).json;
    return state.jobs.find((j: Json) => j.id === job.id);
  };
  const jobs: { who: string; job: Json }[] = [];
  for (let round = 0; round < 3; round++)
    jobs.push(
      ...(await Promise.all([
        ask(anna, a).then((job) => ({ who: "a", job })),
        ask(eva, e).then((job) => ({ who: "e", job })),
      ])),
    );
  for (const { who, job } of jobs) {
    const text = JSON.stringify(job);
    assert.equal(job.status, "SUCCEEDED", text.slice(0, 300));
    const [own, foreign] = who === "a" ? [/Massivholz/, /E-Bikes|Velowerk/] : [/E-Bikes/, /Massivholz|Alpenholz/];
    assert.match(job.result.reply, own);
    assert.doesNotMatch(text, foreign);
    if (who === "e") assert.ok(!text.includes(secret));
    assert.doesNotMatch(job.result.reply, /Studiojeker/);
  }
  // Fremde Quellen lassen sich nicht in einen eigenen Auftrag einschleusen.
  for (const extra of [{ replyToJobId: id.job }, { referenceIds: [id.asset] }]) {
    const r = await eva.post("studio/jobs", chat(e, extra));
    assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(extra)}: ${r.status}`);
  }
});

test("Rechte: Mitarbeit, Firmen-Administration, Plattform-Administration", async () => {
  assert.equal((await beat.get("state")).status, 200);
  for (const [path, body] of [
    ["account/team/invite", { email: `x${run}@alpenholz.example`, role: "MEMBER" }],
    ["account/team/user", { id: id.user, role: "MEMBER" }],
    ["account/company", { revision: 1, name: "Übernommen", profile: {}, knowledge: {} }],
    ["account/integration", { provider: "MAILCHIMP", apiKey: "abcdef1234567890-us17" }],
    ["mail-schedule/start", { confirmDispatch: true }],
    ["mail-schedule/settings", {}],
    ["mail-review/approve-and-plan", {}],
    ["mail-review/approve-and-send", {}],
    [`websites/${id.website}/publish`, {}],
    ["library/brand", {}],
    ["social/connect/meta", {}],
    ["send", {}],
  ] as [string, unknown][])
    assert.equal((await beat.post(path, body)).status, 403, path);
  const view = (await beat.get("account/me")).json;
  assert.equal(view.admin, false);
  assert.deepEqual(view.invites, []);
  assert.ok(!JSON.stringify(view.users).includes("@"), "Mitarbeit sieht fremde Mailadressen");
  assert.equal((await anna.get("account/platform")).status, 404);
  assert.equal((await anna.post("account/platform/company", { id: "test_velowerk", plan: "pro" })).status, 404);
  const platform = await paula.get("account/platform");
  assert.equal(platform.status, 200);
  assert.ok(platform.json.companies.length >= 3);
  assert.ok(!platform.text.includes(secret));
  assert.ok(!(await paula.get("state")).text.includes(secret), "Plattform-Administration sieht Kundeninhalte");
  assert.ok(!platform.text.includes("@"));
  for (const path of ["site-cms/overview", "cms/state", "lead-research/status", "integrations/gpt/status", "customers/masterlist"])
    assert.equal((await anna.get(path)).status, 403, path);
});

const password = `Synthetisch-${randomUUID()}`;
async function company(plan: string, suffix = randomUUID().slice(0, 8)) {
  const admin = new Person();
  const email = `chef.${suffix}@registrierung.example`;
  await admin.ok("account/register", { company: `Registrierung ${suffix}`, name: "Chef Test", email, password, plan });
  return { admin, email, suffix };
}
test("Registrierung legt eine leere, eigene Firma an; Anmeldung und Abmeldung funktionieren", async () => {
  const { admin, email } = await company("start");
  const state = (await admin.get("state")).json;
  assert.deepEqual([state.contacts, state.drafts, state.deliveries, state.suppressions], [[], [], [], []]);
  assert.equal(state.users.length, 1);
  assert.equal((await new Person().post("account/register", { company: "Zweite", name: "Zweiter Test", email, password, plan: "start" })).status, 409);
  assert.equal((await new Person().post("account/register", { company: "Kurz", name: "Kurz Test", email: `k${run}@kurz.example`, password: "kurz", plan: "start" })).status, 400);
  const old = admin.cookie;
  await admin.ok("logout");
  admin.cookie = old;
  assert.equal((await admin.get("state")).status, 401, "Abgemeldete Sitzung ist noch gültig");
  const again = new Person();
  await again.ok("account/login", { email, password });
  assert.equal((await again.get("state")).status, 200);
  const wrong = new Person();
  for (let i = 0; i < 5; i++)
    assert.equal((await wrong.post("account/login", { email, password: "falsch" })).status, 401);
  assert.match((await wrong.post("account/login", { email, password })).text, /15 Minuten/);
});
test("Benutzerlimit gemäss Abo, auch bei gleichzeitigen Einladungen; Einladung gilt einmal", async () => {
  const solo = await company("start");
  assert.equal((await solo.admin.post("account/team/invite", { email: `a.${solo.suffix}@team.example`, role: "MEMBER" })).status, 409);
  const { admin, suffix } = await company("business");
  const results = await Promise.all([1, 2, 3, 4].map((n) => admin.post("account/team/invite", { email: `p${n}.${suffix}@team.example`, role: "MEMBER" })));
  assert.equal(results.filter((r) => r.status === 200).length, 2, "Business: 3 Plätze, einer belegt");
  const token = new URL(results.find((r) => r.status === 200)!.json.link).searchParams.get("token");
  const accept = () => new Person().post("account/invitation/accept", { token, name: "Neu Test", password });
  const both = await Promise.all([accept(), accept()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 410]);
  const me = (await admin.get("account/me")).json;
  assert.deepEqual(me.seats, { used: 2, invited: 1 });
  assert.equal((await admin.post("account/team/user", { id: me.me.id, role: "MEMBER" })).status, 409, "Letzte Administration entfernt");
});
test("Deaktivierung und Rollenwechsel beenden offene Sitzungen sofort", async () => {
  const { admin, suffix } = await company("business");
  const { link } = await admin.ok("account/team/invite", { email: `m.${suffix}@team.example`, role: "ORG_ADMIN" });
  const member = new Person();
  await member.ok("account/invitation/accept", { token: new URL(link).searchParams.get("token"), name: "Mit Arbeit", password });
  const memberId = (await member.get("account/me")).json.me.id;
  await admin.ok("account/team/user", { id: memberId, role: "MEMBER" });
  assert.equal((await member.get("state")).status, 401);
  await member.ok("account/login", { email: `m.${suffix}@team.example`, password });
  assert.equal((await member.get("account/me")).json.admin, false);
  await admin.ok("account/team/user", { id: memberId, active: false });
  assert.equal((await member.get("state")).status, 401);
  assert.equal((await member.post("account/login", { email: `m.${suffix}@team.example`, password })).status, 401);
});
test("Passwort-Wiederherstellung: einmaliger Link, alte Sitzungen enden, keine Auskunft über Konten", async () => {
  const { admin, email } = await company("start");
  const unknown = await nobody.post("account/password/forgot", { email: `niemand.${run}@unbekannt.example` });
  assert.deepEqual([unknown.status, unknown.json], [200, { ok: true }]);
  const { testLink } = await nobody.ok("account/password/forgot", { email });
  const token = new URL(testLink).searchParams.get("token");
  const fresh = `Neu-${randomUUID()}`;
  await nobody.ok("account/password/reset", { token, password: fresh });
  assert.equal((await nobody.post("account/password/reset", { token, password: fresh })).status, 410);
  assert.equal((await admin.get("state")).status, 401);
  assert.equal((await new Person().post("account/login", { email, password })).status, 401);
  await new Person().ok("account/login", { email, password: fresh });
});
test("Zwei-Faktor: zweiter Schritt nötig, Code nur einmal gültig, Wiederherstellungscode als Ersatz", async () => {
  const { admin, email } = await company("start");
  assert.equal((await admin.post("account/mfa/start", { current: "falsch" })).status, 403);
  const { secret: key } = await admin.ok("account/mfa/start", { current: password });
  const step = totpStep();
  assert.equal((await admin.post("account/mfa/enable", { code: "000000" })).status, 400);
  const { recoveryCodes } = await admin.ok("account/mfa/enable", { code: totpCode(key, step) });
  const second = new Person();
  const { challenge } = await second.ok("account/login", { email, password });
  assert.ok(challenge);
  assert.equal((await second.get("state")).status, 401, "Passwort allein genügt noch");
  assert.equal((await second.post("account/login/code", { challenge, code: totpCode(key, step) })).status, 401, "Code zweimal verwendbar");
  await second.ok("account/login/code", { challenge, code: totpCode(key, step + 1) });
  assert.equal((await second.get("state")).status, 200);
  const third = new Person();
  const next = await third.ok("account/login", { email, password });
  await third.ok("account/login/code", { challenge: next.challenge, code: recoveryCodes[0] });
  const fourth = new Person();
  const last = await fourth.ok("account/login", { email, password });
  assert.equal((await fourth.post("account/login/code", { challenge: last.challenge, code: recoveryCodes[0] })).status, 401);
});
test("Gesperrte Firma: Zugang endet sofort, Daten der anderen Firmen bleiben erreichbar", async () => {
  const { admin, email } = await company("start");
  const org = (await admin.get("account/me")).json.company.id;
  await paula.ok("account/platform/company", { id: org, status: "SUSPENDED" });
  assert.equal((await admin.get("state")).status, 401);
  assert.equal((await new Person().post("account/login", { email, password })).status, 401);
  assert.equal((await eva.get("state")).status, 200);
});

test("Kein Versand und keine Veröffentlichung in der Testumgebung", async () => {
  assert.equal((await anna.post("send", { draftId: id.draft, version: 1, confirmDispatch: true })).status, 403);
  assert.ok((await anna.post("mail-schedule/start", { confirmDispatch: true })).status >= 400);
  assert.equal((await anna.get("state")).json.externalSending, false);
  const version = (await anna.get(`websites/${id.website}`)).json.version;
  const published = await anna.post(`websites/${id.website}/publish`, { version, revision: 0, slug: `trennung-${run}`, confirmed: true });
  assert.equal(published.status, 403);
  assert.match(published.text, /Testumgebung/);
  assert.equal((await anna.post("hub/newsletter-video", { assetId: id.asset })).status, 403);
  assert.equal((await anna.post("social/connect/meta")).status, 403);
  assert.equal((await anna.post("account/integration", { provider: "MAILCHIMP", apiKey: "abcdef1234567890-us17" })).status, 403);
});

test("Bereitschaftsprüfung schlägt an, sobald eine einzige Tabelle ungeschützt ist", async () => {
  assert.equal((await fetch(`${BASE}/api/health/ready`)).status, 200);
  await db.$executeRaw`ALTER TABLE "Contact" NO FORCE ROW LEVEL SECURITY`;
  try {
    assert.equal((await fetch(`${BASE}/api/health/ready`)).status, 503);
  } finally {
    await db.$executeRaw`ALTER TABLE "Contact" FORCE ROW LEVEL SECURITY`;
  }
  assert.equal((await fetch(`${BASE}/api/health/ready`)).status, 200);
});
test("Registrierungen sind pro Adresse begrenzt", async () => {
  const headers = { "cf-connecting-ip": `grenze-${randomUUID()}` };
  const statuses = [];
  for (let i = 0; i < 11; i++)
    statuses.push((await new Person().call("POST", "account/register", {}, headers)).status);
  assert.deepEqual([...new Set(statuses.slice(0, 10))], [400]);
  assert.equal(statuses[10], 429);
});
test("Datenbank erzwingt die Trennung auch bei Roh-SQL ohne Filter", async () => {
  const inside = <T>(org: string, work: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<T>) =>
    db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.org', ${org}, true)`;
      return work(tx);
    });
  const tables = await db.$queryRaw<{ t: string; enforced: boolean }[]>`
    SELECT c.relname::text AS t, (c.relrowsecurity AND c.relforcerowsecurity) AS enforced FROM pg_class c
    WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace AND left(c.relname, 1) <> '_'`;
  assert.ok(tables.length >= 40, String(tables.length));
  assert.deepEqual(tables.filter((t) => !t.enforced), []);
  for (const { t } of tables) {
    const [none] = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${t}"`);
    assert.equal(Number(none.n), 0, `${t} ist ohne Firma lesbar`);
  }
  const foreign = await inside("test_velowerk", (tx) => tx.contact.findMany({ where: { organizationId: "test_alpenholz" } }));
  assert.deepEqual(foreign, []);
  assert.equal(await inside("test_velowerk", (tx) => tx.$executeRaw`UPDATE "Contact" SET notes = 'fremd' WHERE id = ${id.contact}`), 0);
  assert.equal(await inside("test_velowerk", (tx) => tx.$executeRaw`DELETE FROM "Contact" WHERE id = ${id.contact}`), 0);
  await assert.rejects(inside("test_velowerk", (tx) => tx.$executeRaw`UPDATE "Contact" SET "organizationId" = 'test_alpenholz'`), /row-level security/);
  await assert.rejects(inside("test_velowerk", (tx) => tx.$executeRaw`INSERT INTO "Draft" (id, "contactId", "updatedAt") VALUES (${randomUUID()}, ${id.contact}, now())`), /gehört nicht zu dieser Firma/);
  // Der Plattformkontext sieht Konten, aber keine Kundeninhalte.
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.system', 'on', true)`;
    assert.ok((await tx.user.count()) > 0);
    for (const t of ["Contact", "Draft", "StudioJob", "StudioAsset", "LibraryItem", "Campaign", "Customer", "Audit"])
      assert.equal(Number((await tx.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${t}"`))[0].n), 0, t);
  });
});
