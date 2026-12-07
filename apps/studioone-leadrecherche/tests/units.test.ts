import { test } from "node:test";
import assert from "node:assert/strict";
import { mailboxKind, companyVariants, normalizeCompany } from "../src/normalize.js";
import { contactLinks, decodeCloudflare, extractContacts, extractEmails, nameMatchesLocal } from "../src/extract.js";
import { domainCandidates, pageBelongsTo } from "../src/sources/website.js";
import { DAILY_TARGET, INDUSTRIES, classifyIndustry, industryByKey, redistributeQuotas, regionForZip } from "../src/domain.js";
import { buildDraft, draftPolicyIssues, evidencedServices } from "../src/draft.js";
import { parseZefixBindings, formatUid, buildZefixQuery } from "../src/sources/zefix.js";
import { keysFor } from "../src/dedupe.js";
import { headerMap, rowFor, markerOf } from "../src/sheets.js";
import { sparqlResult, MASTER_HEADER } from "./helpers.js";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

test("Branchenkontingente ergeben 100 und werden dynamisch umverteilt", () => {
  assert.equal(DAILY_TARGET, 100);
  assert.deepEqual(INDUSTRIES.map((i) => i.quota), [25, 20, 15, 10, 10, 10, 10]);
  const base = Object.fromEntries(INDUSTRIES.map((i) => [i.key, i.quota]));
  const q = redistributeQuotas(base, { lebensmittel: 3 }, new Set(["lebensmittel"]));
  assert.equal(q.lebensmittel, 3);
  assert.equal(Object.values(q).reduce((a, b) => a + b, 0), 100);
  assert.ok(q.handwerk > 25);
});

test("Adressregel: info@ und Sammeladressen nie, marketing@/kommunikation@ erlaubt", () => {
  assert.equal(mailboxKind("info@firma.ch"), "GENERIC");
  assert.equal(mailboxKind("office@firma.ch"), "GENERIC");
  assert.equal(mailboxKind("info.solothurn@firma.ch"), "GENERIC");
  assert.equal(mailboxKind("marketing@firma.ch"), "TEAM");
  assert.equal(mailboxKind("kommunikation@firma.ch"), "TEAM");
  assert.equal(mailboxKind("hans.muster@firma.ch"), "PERSONAL");
});

test("E-Mails: mailto, Text, [at]-Schreibweise und Cloudflare werden gelesen, nicht erraten", () => {
  const encoded = (() => {
    const key = 0x42;
    const plain = "anna.beispiel@test-firma.ch";
    return key.toString(16) + [...plain].map((c) => (c.charCodeAt(0) ^ key).toString(16).padStart(2, "0")).join("");
  })();
  assert.equal(decodeCloudflare(encoded), "anna.beispiel@test-firma.ch");
  const html = `<a href="mailto:peter.test@test-firma.ch">Mail</a> <p>max.probe [at] test-firma [dot] ch</p><span data-cfemail="${encoded}"></span>`;
  const emails = extractEmails(html).sort();
  assert.deepEqual(emails, ["anna.beispiel@test-firma.ch", "max.probe@test-firma.ch", "peter.test@test-firma.ch"]);
});

test("Namensabgleich mit der Adresse", () => {
  assert.ok(nameMatchesLocal("hans.muster", "Hans", "Muster"));
  assert.ok(nameMatchesLocal("h.muster", "Hans", "Muster"));
  assert.ok(nameMatchesLocal("hmuster", "Hans", "Muster"));
  assert.ok(nameMatchesLocal("juerg.mueller", "Jürg", "Müller"));
  assert.ok(!nameMatchesLocal("peter.meier", "Hans", "Muster"));
});

test("Kontakt nur mit belegtem Namen und Funktion auf derselben Seite; keine geratene Adresse", () => {
  const pages = [
    { url: "https://test-firma.ch/team", html: "<p>Hans Muster</p><p>Geschäftsführer</p><p>hans.muster@test-firma.ch</p><p>Info: info@test-firma.ch</p>" },
    { url: "https://test-firma.ch/kontakt", html: "<p>Erika Beispiel, Leiterin Marketing</p>" },
  ];
  const contacts = extractContacts(pages, "test-firma.ch");
  assert.equal(contacts.length, 1, "Erika hat keine publizierte Adresse und wird nicht erraten");
  assert.equal(contacts[0].email, "hans.muster@test-firma.ch");
  assert.equal(contacts[0].firstName, "Hans");
  assert.match(contacts[0].role, /Geschäftsführer/);
  const foreign = extractContacts([{ url: "https://x.ch", html: "<p>Hans Muster, Inhaber</p><p>hans.muster@gmail.com</p>" }], "test-firma.ch");
  assert.equal(foreign.length, 0, "fremde Domain wird nicht übernommen");
});

test("marketing@ erhält nur eine Ansprechperson mit Marketingfunktion", () => {
  const contacts = extractContacts([{ url: "https://test-firma.ch/kontakt", html: "<p>Lea Probe – Leiterin Marketing</p><p>marketing@test-firma.ch</p>" }], "test-firma.ch");
  assert.equal(contacts[0].kind, "TEAM");
  assert.equal(contacts[0].lastName, "Probe");
});

test("Funktion einer Nachbarperson wird nicht übernommen", () => {
  const html = "<h2>Team</h2><p>Lea Probe – Leiterin Marketing</p><p>Tom Neu</p><p>tom.neu@probe.ch</p>";
  const [tom] = extractContacts([{ url: "https://probe.ch/team", html }], "probe.ch");
  assert.equal(tom.firstName, "Tom");
  assert.equal(tom.role, "");
});

test("Kontaktlinks bleiben auf derselben Website", () => {
  const links = contactLinks('<a href="/team">Team</a><a href="https://andere.ch/kontakt">X</a><a href="/datei.pdf">Impressum</a><a href="/produkte">Produkte</a>', "https://www.test-firma.ch/");
  assert.deepEqual(links, ["https://www.test-firma.ch/team"]);
});

test("Domainkandidaten und Website-Zugehörigkeit", () => {
  assert.deepEqual(domainCandidates("Muster Haustechnik GmbH").slice(0, 2), ["musterhaustechnik.ch", "muster-haustechnik.ch"]);
  assert.ok(domainCandidates("Bäckerei Zürcher AG").includes("baeckereizuercher.ch"));
  const company = { name: "Muster Haustechnik GmbH", uid: "CHE-123.456.789", zip: "4500", locality: "Solothurn" };
  assert.ok(pageBelongsTo("Muster Haustechnik GmbH, UID CHE-123.456.789", company));
  assert.ok(pageBelongsTo("Muster Haustechnik · 4500 Solothurn", company));
  assert.equal(pageBelongsTo("Muster Haustechnik · 8000 Zürich", company), null);
});

test("Region und Branche aus offiziellen Zefix-Angaben", () => {
  assert.equal(regionForZip("4500")?.label, "Solothurn");
  assert.equal(regionForZip("2502")?.label, "Biel");
  assert.equal(regionForZip("8000"), null);
  assert.equal(classifyIndustry("Ausführung von Sanitär- und Heizungsinstallationen")?.key, "handwerk");
  assert.equal(classifyIndustry("Entwicklung von Software und Informatikdienstleistungen")?.key, "it");
  assert.equal(classifyIndustry("Halten von Beteiligungen"), null);
});

test("Zefix: Holding, Liquidation und Orte ausserhalb werden übersprungen", () => {
  const page = parseZefixBindings(
    sparqlResult([
      { ehra: 30, name: "Muster Haustechnik GmbH", purpose: "Sanitär und Heizung", zip: "4500", city: "Solothurn", uid: "CHE123456789" },
      { ehra: 20, name: "Beispiel Holding AG", purpose: "Halten von Beteiligungen", zip: "4500", city: "Solothurn" },
      { ehra: 10, name: "Alt AG in Liquidation", purpose: "Metallbau", zip: "4500", city: "Solothurn" },
      { ehra: 5, name: "Zürich Bau AG", purpose: "Hochbau", zip: "8000", city: "Zürich" },
    ]),
    500,
  );
  assert.equal(page.entries.length, 1);
  assert.equal(page.entries[0].uid, "CHE-123.456.789");
  assert.equal(page.nextBelow, 5);
  assert.equal(page.exhausted, true);
  assert.equal(formatUid("CHE123"), "");
  assert.match(buildZefixQuery("SO", 1000, 50), /FILTER\(\?ehra < 1000\)/);
});

test("Mailentwurf: individuell, belegt, CHF 650, keine abgelaufene Promotion", () => {
  const industry = industryByKey("handwerk");
  const services = evidencedServices(industry, "Wir planen Sanitär und Heizung für Neubau und Umbau.");
  assert.deepEqual(services, ["Sanitär", "Heizung", "Umbau und Renovation"]);
  const draft = buildDraft({ firstName: "Hans", lastName: "Muster", organisation: "Muster Haustechnik GmbH", place: "Solothurn", domain: "musterhaustechnik.ch", industry, services });
  assert.ok(draft.complete, draft.issues.join(" "));
  assert.ok(draft.body.startsWith("Guten Tag Hans Muster"));
  assert.match(draft.body, /Visibility Abo ab CHF 650 pro Monat/);
  assert.match(draft.body, /unverbindliches Gespräch/);
  assert.match(draft.subject, /^Muster Haustechnik: Sanitär, Heizung und Umbau und Renovation in Solothurn/);
  assert.doesNotMatch(draft.body, /kostenlos|gratis|promotion|30\. ?11/i);
  assert.ok(draftPolicyIssues("Aktion", "Bis 30.11. kostenlos").length >= 2);
  const none = buildDraft({ firstName: "Hans", lastName: "Muster", organisation: "X AG", place: "Olten", domain: "x.ch", industry, services: [] });
  assert.equal(none.complete, false, "ohne belegten Leistungsbezug kein Entwurf");
});

test("Dublettenschlüssel inkl. Namensvarianten und Domain", () => {
  const keys = keysFor({ email: "Hans.Muster@Muster-Bau.ch", organisation: "Muster-Bau AG", person: "Hans Muster" });
  const kinds = keys.map((k) => `${k.kind}:${k.value}`);
  assert.ok(kinds.includes("EMAIL:hans.muster@muster-bau.ch"));
  assert.ok(kinds.includes("DOMAIN:muster-bau.ch"));
  assert.ok(kinds.includes("COMPANY:musterbau"));
  assert.deepEqual(companyVariants("Däster-Schild Stiftung").includes(normalizeCompany("Daester Schild Stiftung")), true);
  assert.equal(keysFor({ email: "x@gmail.com" }).some((k) => k.kind === "DOMAIN"), false, "Freemail-Domain ist kein Firmenschlüssel");
});

test("Sheets-Spalten werden dynamisch zugeordnet", () => {
  const shuffled = [...MASTER_HEADER].reverse();
  const { map, missing } = headerMap(shuffled);
  assert.deepEqual(missing, []);
  const row = rowFor({ Person: "A B", Hinweise: "Recherche-ID: abc123" } as never, map, shuffled.length);
  assert.equal(row[0], "Recherche-ID: abc123");
  assert.equal(markerOf(row, map.get("Hinweise")!), "abc123");
  assert.deepEqual(headerMap(["Person"]).missing.length, 14);
});

test("Versandblockade: kein Code für E-Mail-Versand vorhanden", () => {
  const dir = path.resolve("src");
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".ts"));
  for (const file of files) {
    const source = readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(source, /nodemailer|createTransport|sendMail|smtp\.|SMTP_|gmail\.googleapis/i, file);
  }
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies }).some((d) => /mail|smtp/i.test(d)), false);
});

test("Dienstkonto-Schlüssel wird robust gelesen, ohne Geheimnisse zu melden", async () => {
  const { parseServiceAccount, googleConfigProblem } = await import("../src/sheets.js");
  const key = { client_email: "bot@demo.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n" };
  const json = JSON.stringify(key);
  assert.equal(parseServiceAccount(json).clientEmail, key.client_email);
  assert.equal(parseServiceAccount(`'${json}'`).clientEmail, key.client_email);
  assert.equal(parseServiceAccount(Buffer.from(json).toString("base64")).clientEmail, key.client_email);
  assert.equal(parseServiceAccount("/etc/secrets/key.json", () => json).clientEmail, key.client_email);
  const rawNewlines = json.replace(/\\n/g, "\n");
  assert.equal(parseServiceAccount(rawNewlines).privateKey.includes("ABC"), true);
  const broken = parseServiceAccount('{"client_email": x, "private_key": "GEHEIM"}');
  assert.match(broken.problem, /JSON ungültig/);
  assert.doesNotMatch(broken.problem, /GEHEIM/);
  assert.equal(parseServiceAccount(JSON.stringify({ private_key: "k" })).problem, "client_email fehlt");
  assert.equal(googleConfigProblem({ LEAD_SHEET_ID: "abc" }), "GOOGLE_SERVICE_ACCOUNT_JSON fehlt");
});
