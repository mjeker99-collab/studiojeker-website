import { test } from "node:test";
import assert from "node:assert/strict";
import { mailboxKind, companyVariants, normalizeCompany } from "../src/normalize.js";
import { contactLinks, decodeCloudflare, extractContacts, extractEmails, nameMatchesLocal } from "../src/extract.js";
import { domainCandidates, pageBelongsTo } from "../src/sources/website.js";
import { DAILY_TARGET, INDUSTRIES, classifyIndustry, industryByKey, redistributeQuotas, regionForZip } from "../src/domain.js";
import { buildDraft, draftPolicyIssues, evidencedServices, qualityIssues } from "../src/draft.js";
import { activePromotion, quotasFor, settingsSchema, DEFAULT_SETTINGS } from "../src/settings.js";
import { parseCsv } from "../src/legacy.js";
import { parseZefixBindings, formatUid, buildZefixQuery } from "../src/sources/zefix.js";
import { keysFor, companySimilarity } from "../src/dedupe.js";
import { headerMap, rowFor, markerOf } from "../src/sheets.js";
import { sparqlResult, MASTER_HEADER } from "./helpers.js";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

test("Branchenkontingente ergeben 100 und werden dynamisch umverteilt", () => {
  assert.equal(DAILY_TARGET, 100);
  assert.equal(INDUSTRIES.length, 10);
  assert.equal(INDUSTRIES.reduce((a, i) => a + i.quota, 0), 100);
  const base = Object.fromEntries(INDUSTRIES.map((i) => [i.key, i.quota]));
  const q = redistributeQuotas(base, { lebensmittel: 3 }, new Set(["lebensmittel"]));
  assert.equal(q.lebensmittel, 3);
  assert.equal(Object.values(q).reduce((a, b) => a + b, 0), 100);
  assert.ok(Object.entries(q).some(([k, v]) => k !== "lebensmittel" && v > base[k]));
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
  assert.equal(regionForZip("4500")?.label, "Solothurn und Wasseramt");
  assert.equal(regionForZip("2502")?.label, "Biel und Seeland");
  assert.equal(regionForZip("2540")?.key, "grenchen");
  assert.equal(regionForZip("3250")?.key, "biel");
  assert.equal(regionForZip("3550")?.key, "burgdorf");
  assert.equal(regionForZip("4702")?.key, "olten");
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
      { ehra: 15, name: "Eigen Immobilien AG", purpose: "Erwerb und Halten von Liegenschaften", zip: "4500", city: "Solothurn" },
      { ehra: 12, name: "Aktiv Immobilien GmbH", purpose: "Bewirtschaftung und Vermittlung von Immobilien", zip: "4500", city: "Solothurn" },
      { ehra: 10, name: "Alt AG in Liquidation", purpose: "Metallbau", zip: "4500", city: "Solothurn" },
      { ehra: 5, name: "Zürich Bau AG", purpose: "Hochbau", zip: "8000", city: "Zürich" },
    ]),
    500,
  );
  assert.deepEqual(page.entries.map((e) => e.name), ["Muster Haustechnik GmbH", "Aktiv Immobilien GmbH"], "aktive Immobiliendienstleister bleiben, passive Liegenschaftsfirmen nicht");
  assert.equal(classifyIndustry("Bewirtschaftung und Vermittlung von Immobilien")?.key, "immobilien");
  assert.equal(page.entries[0].uid, "CHE-123.456.789");
  assert.equal(page.nextBelow, 5);
  assert.equal(page.exhausted, true);
  assert.equal(formatUid("CHE123"), "");
  assert.match(buildZefixQuery("SO", 1000, 50), /FILTER\(\?ehra < 1000\)/);
});

test("Mailentwurf: individuell, belegt, CHF 650, 2–3 Ideen, Nutzen, Absenderin, keine abgelaufene Promotion", () => {
  const industry = industryByKey("handwerk");
  const services = evidencedServices(industry, "Wir planen Sanitär und Heizung für Neubau und Umbau.");
  assert.deepEqual(services, ["Sanitär", "Heizung", "Umbau und Renovation"]);
  const draft = buildDraft({ firstName: "Hans", lastName: "Muster", organisation: "Muster Haustechnik GmbH", place: "Solothurn", domain: "musterhaustechnik.ch", industry, services });
  assert.ok(draft.complete, draft.issues.join(" "));
  assert.ok(draft.body.startsWith("Guten Tag Hans Muster"));
  assert.match(draft.body, /Visibility Abo ab CHF 650 pro Monat/);
  assert.match(draft.body, /unverbindliches Gespräch/);
  assert.match(draft.body, /Der Nutzen für Sie:/);
  assert.match(draft.body, /Nora Jeker\nStudiojeker GmbH/);
  const ideas = draft.body.split("\n").filter((l) => l.startsWith("– "));
  assert.ok(ideas.length >= 2 && ideas.length <= 3);
  assert.match(draft.subject, /Muster Haustechnik/);
  assert.doesNotMatch(draft.body, /kostenlos|gratis|promotion|30\. ?11/i);
  assert.ok(draftPolicyIssues("Aktion", "Bis 30.11. kostenlos").length >= 2);
  const none = buildDraft({ firstName: "Hans", lastName: "Muster", organisation: "X AG", place: "Olten", domain: "x.ch", industry, services: [] });
  assert.equal(none.complete, false, "ohne belegten Leistungsbezug kein Entwurf");
  const other = buildDraft({ firstName: "Eva", lastName: "Kern", organisation: "Kern Elektro AG", place: "Olten", domain: "kernelektro.ch", industry, services: ["Elektroinstallationen"] });
  assert.notEqual(other.body, draft.body, "keine Serienbriefe mit nur ausgetauschtem Namen");
});

test("Qualitätskontrolle erkennt falsche Anrede, unbelegte Aussagen, Versprechen und fehlende Pflichtinhalte", () => {
  const industry = industryByKey("it");
  const ev = { firstName: "Lea", lastName: "Probe", organisation: "Probe Informatik AG", services: ["Softwareentwicklung"], industry, promotion: null };
  const good = buildDraft({ ...ev, place: "Olten", domain: "probe.ch" });
  assert.deepEqual(qualityIssues(good, ev), []);
  const issues = (body: string) => qualityIssues({ subject: good.subject, body }, ev).join(" ");
  assert.match(issues(good.body.replace("Guten Tag Lea Probe", "Guten Tag Max Muster")), /Anrede/);
  assert.match(issues(good.body.replace("Der Nutzen für Sie:", "Der Nutzen für Sie: Als Marktführer")), /Unbelegte Aussage/);
  assert.match(issues(`${good.body}\nWir garantieren mehr Umsatz.`), /Versprechen/);
  assert.match(issues(good.body.replace("Nora Jeker", "")), /Absenderin/);
  assert.match(issues(good.body.replace("Visibility Abo ab CHF 650 pro Monat", "Abo")), /CHF 650/);
  assert.match(issues(`${good.body}\nDer erste Monat ist gratis.`), /Gratisangebot/);
  assert.match(issues(good.body.replace("Softwareentwicklung", "Softwareentwicklung und Cloud-Lösungen")), /Nicht belegte Leistungen/);
});

test("Promotionen: nur zentral konfiguriert und nur im Gültigkeitszeitraum, die Promotion bis 30.11.2026 nie", () => {
  const expired = { text: "Bis Ende November gilt unser Startangebot für Neukunden.", validFrom: "2026-11-01", validUntil: "2026-11-30" };
  const future = { text: "Im Januar gilt unser Startangebot für Neukunden mit persönlicher Beratung.", validFrom: "2027-01-01", validUntil: "2027-01-31" };
  assert.equal(activePromotion([expired], "2026-12-23"), null);
  assert.equal(activePromotion([expired, future], "2027-01-15"), future);
  const industry = industryByKey("handwerk");
  const base = { firstName: "Hans", lastName: "Muster", organisation: "Muster AG", place: "Solothurn", domain: "muster.ch", industry, services: ["Sanitär"] };
  const withPromo = buildDraft({ ...base, promotion: activePromotion([future], "2027-01-15") });
  assert.ok(withPromo.complete, withPromo.issues.join(" "));
  assert.ok(withPromo.body.includes(future.text));
  const without = buildDraft({ ...base, promotion: activePromotion([expired], "2026-12-23") });
  assert.ok(!without.body.includes(expired.text));
});

test("Kontingente folgen Tagesziel und gewählten Branchen", () => {
  const all = quotasFor({ dailyTarget: 100, industries: INDUSTRIES.map((i) => i.key) });
  assert.equal(Object.values(all).reduce((a, b) => a + b, 0), 100);
  const two = quotasFor({ dailyTarget: 50, industries: ["it", "bau"] });
  assert.deepEqual(Object.keys(two).sort(), ["bau", "it"]);
  assert.equal(two.it + two.bau, 50);
  assert.ok(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, regions: [] }).success === false);
  assert.equal(DEFAULT_SETTINGS.dailyHour, 8);
});

test("Unscharfe Firmenübereinstimmung: Schreibweisen und Filialen ähnlich, fremde Firmen nicht", () => {
  assert.ok(companySimilarity(normalizeCompany("Muster Haustechnik GmbH"), normalizeCompany("Muster-Haustechnik AG")) >= 0.8);
  assert.ok(companySimilarity(normalizeCompany("Muster Bau Olten AG"), normalizeCompany("Muster Bau AG")) >= 0.8);
  assert.ok(companySimilarity(normalizeCompany("Muster Bau AG"), normalizeCompany("Meier Transporte AG")) < 0.5);
});

test("CSV-Nachträge werden mit Semikolon und Anführungszeichen gelesen", () => {
  const rows = parseCsv('Person;Organisation;E-Mail\n"Muster; Hans";Alt AG;hans@alt.ch\n');
  assert.deepEqual(rows[1], ["Muster; Hans", "Alt AG", "hans@alt.ch"]);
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
  const { serviceAccountSource } = await import("../src/sheets.js");
  const noFile = () => { throw new Error("fehlt"); };
  assert.equal(serviceAccountSource({ GOOGLE_SERVICE_ACCOUNT_JSON: "/etc/secrets/x.json", "google-service-account.json": json }, noFile), json, "Schlüssel in falsch benannter Variable wird gefunden");
  assert.equal(serviceAccountSource({ GOOGLE_SERVICE_ACCOUNT_JSON: json, "google-service-account.json": "df94zufall" }, noFile), json);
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

test("Branchenzuordnung: Dienstleistung ist nur Auffangbranche, neue Stichwörter greifen", async () => {
  assert.equal(classifyIndustry("Planung und Montage von Photovoltaikanlagen")?.key, "energie");
  assert.equal(classifyIndustry("Beratung und Planung im Bereich Fernwärme")?.key, "energie");
  assert.equal(classifyIndustry("Herstellung von Backwaren und Beratung")?.key, "lebensmittel");
  assert.equal(classifyIndustry("Handel mit Ersatzteilen und Komponenten")?.key, "handel");
  assert.equal(classifyIndustry("Immobilienberatung und Bauherrenberatung")?.key, "immobilien");
  assert.equal(classifyIndustry("Unternehmensberatung und Treuhand")?.key, "dienstleistung");
});

test("Sprache der Website: französisch wird erkannt, zweisprachig mit deutschem Inhalt nicht", async () => {
  const { siteLanguage } = await import("../src/extract.js");
  assert.equal(siteLanguage('<html lang="fr"><body>Bienvenue</body></html>'), "fr");
  const fr = "<html><body>" + "Nous sommes votre entreprise avec une équipe pour vos services depuis 1990. ".repeat(3) + "</body></html>";
  assert.equal(siteLanguage(fr), "fr");
  assert.equal(siteLanguage('<html lang="de"><body>Wir sind Ihr Partner mit Team und Kontakt. Nous</body></html>'), "de");
});

test("Priorität: A Marketing, B andere Funktion, C ohne Funktion oder französische Website", async () => {
  const { leadPriority } = await import("../src/export.js");
  assert.equal(leadPriority({ role: "Leiterin Marketing", verificationNote: "" }), "A");
  assert.equal(leadPriority({ role: "Geschäftsführer", verificationNote: "" }), "B");
  assert.equal(leadPriority({ role: "", verificationNote: "Funktion nicht veröffentlicht" }), "C");
  assert.equal(leadPriority({ role: "Inhaber", verificationNote: "Website französischsprachig – Entwurf auf Deutsch" }), "C");
});
