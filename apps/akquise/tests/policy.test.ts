import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
  verifiedContact,
  legalAllowed,
  normalizeEmail,
  personKey,
  messageHash,
  assertExternalSendingAllowed,
} from "../lib/policy";
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_CONTACTS,
  parseImport,
  validateRows,
} from "../lib/import";
import { hashPassword, checkPassword } from "../lib/auth";
import { createMetanetTransport, renderLocalMessage } from "../lib/mail";
import type { Contact } from "@prisma/client";
import {
  generateDraft,
  importedDraft,
  assertNoraMailText,
  noraSenderText,
} from "../lib/generation";
import { sendInternalSmtpTest } from "../lib/smtp-test";
import type { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import {
  signedMessage,
  signatureParts,
  signatureAssets,
} from "../lib/mail-signature";
import { signatureAttachments } from "../lib/mail-signature-assets";
import sharp from "sharp";

test("Nora-Signatur ersetzt bekannte Textsignatur und erhält Nachricht und Widerspruchshinweis", () => {
  const body =
    "Guten Tag\n\nIhre Architektur.\n\nFreundliche Grüsse\nNora Jeker\nStudiojeker – We create visibility\nstudiojeker.ch\n\nFalls Sie keinen weiteren Kontakt wünschen, genügt eine kurze Antwort.";
  const signed = signedMessage(body);
  assert.equal((signed.text.match(/Nora Jeker/g) || []).length, 1);
  assert.match(signed.text, /Ihre Architektur/);
  assert.match(signed.text, /\+41 78 601 78 85/);
  assert.match(signed.text, /Hauptstrasse 73\nCH-4528 Zuchwil/);
  assert.ok(
    signed.text.endsWith(
      "Falls Sie keinen weiteren Kontakt wünschen, genügt eine kurze Antwort.",
    ),
  );
  assert.match(signed.html, /cid:nora-jeker@signature/);
  assert.match(signed.html, /cid:studiojeker-logo@signature/);
  assert.match(signedMessage(body, true).html, /\/brand\/mail\/nora.jpg/);
  assert.deepEqual(signatureParts("Eigener Text\nPS: Zusatz"), {
    before: "Eigener Text\nPS: Zusatz",
    after: "",
  });
  assert.match(
    signedMessage("<img src=x onerror=alert(1)> & Text").html,
    /&lt;img/,
  );
  assert.doesNotMatch(
    signedMessage("<script>alert(1)</script>").html,
    /<script>/,
  );
  assert.match(signedMessage("Grüsse\nAndere Person").text, /Andere Person/);
});

test("Signaturbilder und HTML sind Bestandteil der Freigabe und des lokalen MIME", async () => {
  const attachments = await signatureAttachments();
  assert.equal(attachments.length, 2);
  for (const [index, asset] of attachments.entries()) {
    const dimensions = await sharp(asset.content).metadata();
    assert.equal(dimensions.width, signatureAssets[index].width);
    assert.equal(dimensions.height, signatureAssets[index].height);
    assert.ok(
      asset.content.length < 30000,
      "Keine grossen Originalbilder im Versand",
    );
    assert.equal(asset.contentDisposition, "inline");
  }
  const html = signedMessage("Test").html;
  assert.match(html, /alt="Studiojeker" width="180" height="83"/);
  assert.match(html, /alt="Nora Jeker" width="160" height="90"/);
  assert.match(html, /<font face="Arial,Helvetica,sans-serif" size="3"/);
  const oldHash = createHash("sha256")
    .update(JSON.stringify(["anna@example.test", "Test", "Text"]))
    .digest("hex");
  assert.notEqual(messageHash("anna@example.test", "Test", "Text"), oldHash);
  const mime = await renderLocalMessage({
    recipient: "anna@example.test",
    subject: "Test",
    body: "Guten Tag",
    messageId: "<signature@example.test>",
  });
  assert.match(mime, /multipart\/alternative/);
  assert.match(mime, /Content-Type: text\/plain/);
  assert.match(mime, /Content-Type: text\/html/);
  assert.match(mime, /Content-ID: <nora-jeker@signature>/);
  assert.match(mime, /Content-ID: <studiojeker-logo@signature>/);
  assert.match(mime, /Content-Disposition: inline/);
});

test("Separate SMTP-Testmail bindet Empfänger, bestätigt Versand und verhindert Wiederholung", async () => {
  const env = {
    MAIL_MODE: "test",
    ENABLE_EMAIL_SENDING: "true",
    SMTP_CONFIGURATION_CONFIRMED: "true",
    SMTP_HOST: "jovinus.metanet.ch",
    SMTP_USER: "njeker@studiojeker.ch",
    MAIL_FROM: "njeker@studiojeker.ch",
    SMTP_PASSWORD: "synthetic-test-only",
    SMTP_PORT: "465",
    SMTP_SECURE: "true",
    TEST_MAIL_RECIPIENTS: "njeker@studiojeker.ch",
    NODE_ENV: "test",
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, env);
  type Entry = { action: string; entityId: string; createdAt?: Date };
  const records: Entry[] = [];
  let active = true;
  const audit = {
    async findFirst({
      where,
    }: {
      where: { action: string; entityId?: string; createdAt?: { gte: Date } };
    }) {
      return (
        records.find(
          (r) =>
            r.action === where.action &&
            (!where.entityId || r.entityId === where.entityId) &&
            (!where.createdAt || r.createdAt! >= where.createdAt.gte),
        ) ?? null
      );
    },
    async create({ data }: { data: Entry }) {
      records.push({ ...data, createdAt: new Date() });
      return data;
    },
  };
  const tx = {
    draftVersion: {
      async findUnique() {
        return {
          subject: "Projekt",
          body: "Persönliche Mail mit Bild",
          draft: { version: 2 },
        };
      },
    },
    audit,
    user: {
      async findFirst() {
        return active
          ? { name: "Martin Jeker", email: "martin@example.test", active: true }
          : null;
      },
    },
    async $executeRaw() {},
  };
  const client = {
    audit,
    async $transaction(fn: (value: typeof tx) => Promise<void>) {
      return fn(tx);
    },
  } as unknown as PrismaClient;
  let sends = 0;
  const sender: import("../lib/mail").SmtpSender = async (message) => {
    sends++;
    assert.deepEqual(message.envelopeRecipients, ["njeker@studiojeker.ch"]);
    assert.equal(message.recipient, "njeker@studiojeker.ch");
    assert.equal(message.test, true);
    assert.match(message.body, /interne Testmail/);
    assert.equal(records.at(-1)?.action, "SMTP_TEST_STARTED");
    return { accepted: ["njeker@studiojeker.ch"], rejected: [] };
  };
  const request = { requestId: randomUUID(), confirmed: true };
  try {
    for (const mode of ["disabled", "production"]) {
      process.env.MAIL_MODE = mode;
      await assert.rejects(
        sendInternalSmtpTest("martin", request, sender, client),
      );
    }
    process.env.MAIL_MODE = "test";
    process.env.TEST_MAIL_RECIPIENTS = "other@studiojeker.ch";
    await assert.rejects(
      sendInternalSmtpTest("martin", request, sender, client),
    );
    process.env.TEST_MAIL_RECIPIENTS = env.TEST_MAIL_RECIPIENTS;
    await assert.rejects(
      sendInternalSmtpTest(
        "martin",
        { ...request, confirmed: false },
        sender,
        client,
      ),
    );
    await assert.rejects(
      sendInternalSmtpTest(
        "martin",
        { ...request, recipient: "outside@example.test" },
        sender,
        client,
      ),
    );
    active = false;
    await assert.rejects(
      sendInternalSmtpTest("martin", request, sender, client),
    );
    active = true;
    assert.equal(sends, 0);
    await sendInternalSmtpTest("martin", request, sender, client);
    assert.equal(records.at(-1)?.action, "SMTP_TEST_ACCEPTED");
    await assert.rejects(
      sendInternalSmtpTest("martin", request, sender, client),
      /bereits gestartet/,
    );
    await assert.rejects(
      sendInternalSmtpTest(
        "martin",
        { ...request, requestId: randomUUID() },
        sender,
        client,
      ),
      /Minute/,
    );
    assert.equal(sends, 1);
    records.length = 0;
    const failed = { ...request, requestId: randomUUID() };
    await assert.rejects(
      sendInternalSmtpTest(
        "martin",
        failed,
        async () => {
          throw new Error("secret must not escape");
        },
        client,
      ),
      /nicht bestätigt/,
    );
    assert.equal(records.at(-1)?.action, "SMTP_TEST_UNCERTAIN");
    await assert.rejects(
      sendInternalSmtpTest("martin", failed, sender, client),
      /bereits gestartet/,
    );
    assert.equal(sends, 1);
    records.length = 0;
    process.env.MAIL_MODE = "production";
    await assert.rejects(
      sendInternalSmtpTest(
        "martin",
        {
          ...request,
          requestId: randomUUID(),
          draft: { id: "draft", version: 1 },
        },
        sender,
        client,
      ),
      /geändert/,
    );
    await sendInternalSmtpTest(
      "martin",
      {
        ...request,
        requestId: randomUUID(),
        draft: { id: "draft", version: 2 },
      },
      async (message) => {
        assert.equal(message.subject, "Projekt");
        assert.equal(message.body, "Persönliche Mail mit Bild");
        assert.deepEqual(message.envelopeRecipients, ["njeker@studiojeker.ch"]);
        assert.equal(message.test, true);
        return { accepted: ["njeker@studiojeker.ch"], rejected: [] };
      },
      client,
    );
    assert.equal(records.at(-1)?.action, "SMTP_TEST_ACCEPTED");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
const base = {
  email: "anna.muster@example.test",
  confidence: "VERIFIED",
  verifiedAt: new Date("2026-01-01"),
  sourceUrl: "https://example.test/source",
  hook: "Dokumentierte Recherche.",
  status: "VERIFIED",
};
const architectureBody = `Guten Tag Frau Muster

Studiojeker unterstützt Architekturbüros mit 3D-Visualisierungen, Architekturfotografie und Projektfilmen.

Wäre ein kurzer Austausch interessant?

Freundliche Grüsse
Nora Jeker
Studiojeker
studiojeker.ch`;
const architectureNotes = `Originalname: Anna Muster
Prüfstatus: Persönliche Adresse und Rolle auf offizieller Website veröffentlicht
Prüfdatum: 01.01.2026
Newsletter-Einwilligung: Keine Einwilligung dokumentiert
Akquise-Status: ENTWURF – NICHT VERSENDEN
Betreff: Architektur und Projekte sichtbar machen
E-Mail-Entwurf: ${architectureBody}
Herkunft: Recherche 01.01.2026
Hinweise: Vor Versand erneut prüfen; keine Newsletter-Einwilligung.`;
const architectureContact = {
  ...base,
  organisation: "Beispiel Architekten AG",
  firstName: "Anna",
  lastName: "Muster",
  industry: "",
  service: "",
  notes: architectureNotes,
} as Contact;

test("Bestehender importierter Mailtext hat Vorrang und enthält keine internen Metadaten", async () => {
  const generated = await generateDraft(architectureContact, {
    async generate() {
      throw new Error("Importierten Text nicht neu generieren");
    },
  });
  assert.deepEqual(generated, {
    subject: "Architektur und Projekte sichtbar machen",
    body: architectureBody,
  });
  assert.doesNotMatch(
    generated.body,
    /Herkunft:|Hinweise:|Prüfstatus:|Akquise-Status:/,
  );
  assert.equal(architectureContact.notes, architectureNotes);
});
test("Importierter Mailtext erhält die Anrede ohne Vornamen", async () => {
  const generated = await generateDraft({
    ...architectureContact,
    notes: architectureNotes.replace(
      "E-Mail-Entwurf: Guten Tag Frau Muster",
      "E-Mail-Entwurf: Guten Tag Anna Muster",
    ),
  } as Contact);
  assert.equal(generated.body, architectureBody);
  assert.doesNotMatch(generated.body.split("\n")[0], /Anna/);
});
test("Beide Masterlisten-Betreffnamen und Windows-Zeilenumbrüche bleiben lesbar", () => {
  const notes = architectureNotes
    .replace("Betreff:", "E-Mail-Betreff:")
    .replaceAll("\n", "\r\n");
  assert.equal(importedDraft(notes)?.body, architectureBody);
  assert.equal(
    importedDraft(`Betreff: Architektur\nE-Mail-Entwurf:\n${architectureBody}`)
      ?.body,
    architectureBody,
  );
  assert.equal(importedDraft("Nur eine interne Recherche-Notiz."), null);
});
test("Unvollständige oder mehrdeutige importierte Entwürfe werden nicht still ersetzt", () => {
  for (const notes of [
    "Betreff: Architektur",
    "E-Mail-Entwurf: Text",
    "Betreff: \nE-Mail-Entwurf: Text",
    "Betreff: Architektur\nE-Mail-Entwurf:\nHinweise: Intern",
    architectureNotes + "\nBetreff: Zweiter Betreff",
    architectureNotes + "\nE-Mail-Entwurf: Zweiter Text",
    `Betreff: ${"x".repeat(251)}\nE-Mail-Entwurf: Text`,
  ])
    assert.throws(() => importedDraft(notes), /Importierter Mailentwurf/);
});
test("Auch importierte Mailtexte umgehen keine Kontaktprüfung", async () => {
  await assert.rejects(
    generateDraft({ ...architectureContact, confidence: "UNCONFIRMED" }),
  );
  await assert.rejects(
    generateDraft({ ...architectureContact, status: "DO_NOT_CONTACT" }),
  );
});
test("Lokale Vorlage erkennt Architekten bei leerer Branche im Organisationsnamen", async () => {
  const generated = await generateDraft({ ...architectureContact, notes: "" });
  assert.match(generated.subject, /Architekturvisualisierungen/);
  assert.doesNotMatch(generated.body, /Businessfotografie/);
  const explicit = await generateDraft({
    ...architectureContact,
    notes: "",
    service: "Projektfilmen",
  });
  assert.match(explicit.body, /Projektfilmen/);
  const industry = await generateDraft({
    ...architectureContact,
    notes: "",
    industry: "Industrie",
  });
  assert.match(industry.body, /Businessfotografie/);
});
test("Kontakte ohne Adresse bleiben für Entwurf und Freigabe gesperrt", () => {
  assert.throws(() => verifiedContact({ ...base, email: "" }));
});

test("Drive-Masterliste übernimmt alle Personen, auch ohne oder mit gemeinsamer Adresse", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Kontakte");
  sheet.addRow([
    "Person",
    "Funktion",
    "Organisation",
    "Ort",
    "E-Mail",
    "Prüfstatus",
    "Prüfdatum",
    "Priorität",
    "Quellen-URL",
    "Newsletter-Einwilligung",
    "Akquise-Status",
    "Betreff",
    "E-Mail-Entwurf",
    "Herkunft",
    "Hinweise",
  ]);
  for (let i = 0; i < 179; i++) {
    sheet.addRow([
      `Anna Person${i}`,
      "Leitung",
      "Test AG",
      "Bern",
      i < 8 ? "" : i < 11 ? "shared@example.test" : `p${i}@example.test`,
      "Aktuell offiziell",
      "2026-10-19",
      "A",
      "https://example.test",
      "Ja",
      "Freigegeben",
      "Betreff",
      "Entwurf",
      "Drive",
      "Notiz",
    ]);
  }
  book.addWorksheet("Mailverwaltung").addRow(["Nicht importieren"]);
  sheet.getCell("I2").value = {
    text: "https://example.test",
    hyperlink: "https://example.test",
  };
  const rows = await parseImport(
    Buffer.from(await book.xlsx.writeBuffer()),
    "drive.xlsx",
  );
  assert.equal(rows.length, 179);
  assert.equal(rows.filter((r) => !r.email).length, 8);
  assert.equal(
    new Set(rows.filter((r) => r.email).map((r) => r.email)).size,
    169,
  );
  assert.ok(
    rows.every((r) => !r.newsletterConsent && r.confidence === "UNCONFIRMED"),
  );
  assert.match(rows[0].notes, /Herkunft: Drive/);
  assert.match(rows[0].notes, /E-Mail-Entwurf: Entwurf/);
  assert.deepEqual(await generateDraft({ ...rows[8], ...base } as Contact), {
    subject: "Betreff",
    body: "Entwurf",
  });
  sheet.getCell("A2").value = { formula: "1+1", result: 2 };
  await assert.rejects(
    parseImport(Buffer.from(await book.xlsx.writeBuffer()), "drive.xlsx"),
    /Formeln/,
  );
});
test("Nur individuell verifizierte Kontakte sind freigabefähig", () => {
  assert.doesNotThrow(() => verifiedContact(base));
  for (const confidence of ["UNCONFIRMED", "ESTIMATED", "GENERAL"])
    assert.throws(() => verifiedContact({ ...base, confidence }));
  for (const email of [
    "info@example.test",
    "kontakt@example.test",
    "office.team@example.test",
    "sales@example.test",
  ])
    assert.throws(() => verifiedContact({ ...base, email }));
  assert.throws(() => verifiedContact({ ...base, verifiedAt: null }));
  assert.throws(() => verifiedContact({ ...base, status: "DO_NOT_CONTACT" }));
});
test("Rechtliche Prüfung bleibt separat und revisionsgebunden", () => {
  const r = {
    allowed: true,
    contactRevision: 2,
    procurementReviewed: false,
    rationale: "Dokumentierter synthetischer Nachweis.",
  };
  assert.doesNotThrow(() => legalAllowed(r, 2, false));
  assert.throws(() => legalAllowed(null, 2, false));
  assert.throws(() => legalAllowed(r, 3, false));
  assert.throws(() => legalAllowed(r, 2, true));
  assert.doesNotThrow(() =>
    legalAllowed({ ...r, procurementReviewed: true }, 2, true),
  );
});
test("Dublettenschlüssel normalisieren Schreibweisen", () => {
  assert.equal(
    normalizeEmail(" Anna.Muster@EXAMPLE.TEST "),
    "anna.muster@example.test",
  );
  assert.equal(
    personKey(" Anna ", "MUSTER", " Test  AG "),
    personKey("anna", "Muster", "test ag"),
  );
});
test("Alle Nachrichtenteile sind im Freigabehash enthalten", () => {
  const hash = messageHash(base.email, "Betreff", "Text");
  assert.notEqual(hash, messageHash("anders@example.test", "Betreff", "Text"));
  assert.notEqual(hash, messageHash(base.email, "Neu", "Text"));
  assert.notEqual(hash, messageHash(base.email, "Betreff", "Neu"));
});
test("Individuelle Passwörter sind gesalzen und sicher geprüft", () => {
  const password = "synthetisches-passwort-123";
  const a = hashPassword(password),
    b = hashPassword(password);
  assert.notEqual(a, b);
  assert.ok(checkPassword(password, a));
  assert.equal(checkPassword("falsch", a), false);
  assert.throws(() => hashPassword("kurz"));
});
test("SMTP bleibt auch mit aktivierter Umgebungsvariable blockiert", () => {
  process.env.ENABLE_EMAIL_SENDING = "true";
  assert.throws(() => assertExternalSendingAllowed(), /deaktiviert/);
  assert.throws(() => createMetanetTransport(), /deaktiviert/);
  process.env.ENABLE_EMAIL_SENDING = "false";
});
test("Lokale Simulation erstellt MIME ohne SMTP-Verbindung", async () => {
  const mime = await renderLocalMessage({
    recipient: base.email,
    subject: "Synthetischer Test",
    body: "Keine echte Nachricht.",
    messageId: "<test@example.test>",
  });
  assert.match(mime, /Message-ID: <test@example.test>/);
  assert.match(mime, /Keine echte Nachricht/);
});
const csv =
  "organisation,firstName,lastName,email\nTest AG,Anna,Muster,anna.muster@example.test\n";
test("CSV importiert nur Kontakte und keine Einwilligungen oder Versandstatus", async () => {
  const rows = await parseImport(Buffer.from(csv), "test.csv");
  assert.equal(rows[0].confidence, "UNCONFIRMED");
  assert.equal(rows[0].newsletterConsent, false);
  for (const col of ["status", "newsletterConsent", "confidence", "verifiedAt"])
    await assert.rejects(
      parseImport(
        Buffer.from(
          csv
            .replace("email\n", `email,${col}\n`)
            .replace("example.test\n", "example.test,APPROVED\n"),
        ),
        "test.csv",
      ),
    );
});
test("Import erkennt deutsche Spaltennamen mit Semikolon und lehnt Statusspalten weiter ab", async () => {
  const rows = await parseImport(
    Buffer.from(
      "Firma;Vorname;Nachname;E-Mail;Branche;Ort\nTest AG;Anna;Muster;anna.muster@example.test;Architektur;Solothurn\n",
    ),
    "kontakte.csv",
  );
  assert.equal(rows[0].organisation, "Test AG");
  assert.equal(rows[0].firstName, "Anna");
  assert.equal(rows[0].email, "anna.muster@example.test");
  assert.equal(rows[0].industry, "Architektur");
  assert.equal(rows[0].region, "Solothurn");
  await assert.rejects(
    parseImport(
      Buffer.from("Firma;Vorname;Nachname;Status\nTest AG;Anna;Muster;SENT\n"),
      "kontakte.csv",
    ),
    /Spalte «Status» kann nicht importiert werden/,
  );
  await assert.rejects(
    parseImport(
      Buffer.from("Firma;Unternehmen;Vorname;Nachname\nA;B;Anna;Muster\n"),
      "kontakte.csv",
    ),
    /doppelt/,
  );
  await assert.rejects(
    parseImport(
      Buffer.from(
        "Firma;Vorname;Nachname;E-Mail\nTest AG;;Muster;keine-adresse\n",
      ),
      "kontakte.csv",
    ),
    /Zeile 2: «Vorname» fehlt, Die E-Mail-Adresse ist ungültig/,
  );
});
test("Import blockiert Formeln, unerlaubte URLs und Übergrösse; Dubletten in der Datei brechen nicht ab", async () => {
  // Eine doppelte Zeile verwirft nicht mehr die ganze Datei. Die Datenbank
  // übernimmt jede Person einmal und zählt den Rest als übersprungen.
  const repeated = await parseImport(
    Buffer.from(csv + csv.split("\n")[1] + "\n"),
    "test.csv",
  );
  assert.equal(repeated.length, 2);
  await assert.rejects(
    parseImport(
      Buffer.from(csv.replace("Test AG", '=HYPERLINK("bad")')),
      "test.csv",
    ),
  );
  await assert.rejects(
    parseImport(Buffer.alloc(MAX_IMPORT_BYTES + 1), "test.csv"),
  );
  assert.throws(() =>
    validateRows([
      {
        organisation: "Test",
        firstName: "Anna",
        lastName: "Test",
        email: base.email,
        website: "javascript:alert(1)",
      },
    ]),
  );
  await assert.rejects(parseImport(Buffer.from(csv), "test.exe"));
  assert.throws(() =>
    validateRows(Array.from({ length: MAX_IMPORT_CONTACTS + 1 }, () => ({}))),
  );
});
test("XLSX akzeptiert Text und blockiert Formeln", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Kontakte");
  sheet.addRow(["organisation", "firstName", "lastName", "email"]);
  sheet.addRow(["Test AG", "Anna", "Muster", base.email]);
  const rows = await parseImport(
    Buffer.from(await book.xlsx.writeBuffer()),
    "test.xlsx",
  );
  assert.equal(rows.length, 1);
  sheet.getCell("A2").value = { formula: "1+1", result: 2 };
  await assert.rejects(
    parseImport(Buffer.from(await book.xlsx.writeBuffer()), "test.xlsx"),
    /Formeln/,
  );
});

test("Masterliste mit mehreren Blättern und x:-Namespace importiert nur Kontakte", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Masterkontakte");
  sheet.addRow([
    "Person",
    "Funktion",
    "Organisation",
    "Ort",
    "Direkte E-Mail",
    "Prüfstatus",
    "Prüfdatum",
    "Priorität",
    "Kontaktrolle",
    "Kontaktstrategie",
    "Studiojeker-Anknüpfungspunkt",
    "Quellen-URL",
    "Newsletter-Einwilligung",
    "Akquise-Status",
    "E-Mail-Betreff",
    "E-Mail-Entwurf",
  ]);
  sheet.addRow([
    "Anna Beispiel",
    "Leitung",
    "Beispiel AG",
    "Solothurn",
    "anna@example.test",
    "Aktuell offiziell",
    "2026-10-15",
    "A",
    "Leitung",
    "Erstkontakt",
    "Synthetischer Anknüpfungspunkt",
    "https://example.test/quelle",
    "Nicht belegt",
    "Nicht kontaktiert",
    "Betreff",
    "Entwurf",
  ]);
  sheet.addRow(["Ohne E-Mail", "", "Zweite AG", "Solothurn"]);
  book.addWorksheet("Übersicht").addRow(["Nur Übersicht"]);
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  for (const name of Object.keys(zip.files)) {
    if (!name.startsWith("xl/") || !name.endsWith(".xml")) continue;
    const xml = await zip.file(name)!.async("string");
    if (
      !xml.includes(
        'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
      )
    )
      continue;
    zip.file(
      name,
      xml
        .replace(/<(\/?)([A-Za-z][\w.-]*)(?=[\s/>])/g, "<$1x:$2")
        .replaceAll(
          'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
          'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
        ),
    );
  }
  const rows = await parseImport(
    await zip.generateAsync({ type: "nodebuffer" }),
    "master.xlsx",
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[1].email, "");
  assert.equal(rows[0].email, "anna@example.test");
  assert.equal(rows[0].newsletterConsent, false);
  assert.equal(rows[0].confidence, "UNCONFIRMED");
  assert.match(rows[0].notes, /Nicht belegt/);
  assert.deepEqual(await generateDraft({ ...rows[0], ...base } as Contact), {
    subject: "Betreff",
    body: "Entwurf",
  });
});

test("One XLSX master with more than 500 contacts remains importable without approval", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Kontakte");
  sheet.addRow([
    "Person",
    "Funktion",
    "Organisation",
    "Ort",
    "E-Mail",
    "Prüfstatus",
    "Prüfdatum",
    "Priorität",
    "Quellen-URL",
    "Newsletter-Einwilligung",
    "Akquise-Status",
    "Betreff",
    "E-Mail-Entwurf",
    "Herkunft",
    "Hinweise",
  ]);
  for (let i = 0; i < 650; i++) {
    sheet.addRow([
      `Anna Person${i}`,
      "Marketing",
      `Firma ${i} AG`,
      "Solothurn",
      `anna${i}@example.test`,
      "Offiziell",
      "2026-11-01",
      "B",
      "https://example.test/kontakt",
      "Nicht belegt",
      "Keine Versandfreigabe",
      `Betreff ${i}`,
      `Persönlicher Entwurf ${i}`,
      "Recherche",
      "",
    ]);
  }
  const rows = await parseImport(
    Buffer.from(await book.xlsx.writeBuffer()),
    "einzige-masterliste.xlsx",
  );
  assert.equal(rows.length, 650);
  assert.match(rows[649].notes, /E-Mail-Entwurf: Persönlicher Entwurf 649/);
  assert.ok(
    rows.every((r) => r.confidence === "UNCONFIRMED" && !r.newsletterConsent),
  );
});

for (const email of ["marketing@example.test", "kommunikation@example.test"]) {
  const { acquisitionAddressIssue } = await import("../lib/mail-address");
  assert.equal(acquisitionAddressIssue(email), "");
  assert.notEqual(acquisitionAddressIssue("info@example.test"), "");
}

test("Team-Mailvorlage nennt keine erfundene Kontaktperson und Archivierte bleiben gesperrt", async () => {
  const team = {
    ...architectureContact,
    notes: "",
    email: "marketing@example.test",
    firstName: "Marketing",
    lastName: "Team",
    confidence: "VERIFIED" as const,
  };
  const generated = await generateDraft(team);
  assert.match(generated.body, /^Guten Tag\n\n/);
  assert.doesNotMatch(generated.body, /Guten Tag Marketing Team/);
  const namedTeam = await generateDraft({
    ...team,
    firstName: "Anna",
    lastName: "Muster",
  });
  assert.match(namedTeam.body, /^Guten Tag\n\n/);
  const named = await generateDraft({
    ...team,
    email: "anna@example.test",
    firstName: "Anna",
    lastName: "Muster",
  });
  assert.match(named.body, /^Guten Tag Frau Muster\n\n/);
  const male = await generateDraft({
    ...team,
    email: "peter@example.test",
    firstName: "Peter",
    lastName: "Muster",
  });
  assert.match(male.body, /^Guten Tag Herr Muster\n\n/);
  const unknown = await generateDraft({
    ...team,
    email: "andrea@example.test",
    firstName: "Andrea",
    lastName: "Muster",
  });
  assert.match(unknown.body, /^Guten Tag\n\n/);
  await assert.rejects(
    generateDraft({ ...team, archivedAt: new Date("2026-10-10") }),
  );
  await assert.rejects(generateDraft({ ...team, email: "info@example.test" }));
});

test("Legacy-Masterliste normalisiert nur die alte Martin-Signatur auf Nora", () => {
  const legacy = architectureNotes.replace(
    "\nNora Jeker\n",
    "\nMartin Jeker\n",
  );
  const result = importedDraft(legacy);
  assert.ok(result);
  assert.match(result.body, /Freundliche Grüsse\nNora Jeker\n/);
  assert.doesNotMatch(result.body, /Martin Jeker/);
  // Neither the caller's notes nor the original saved master text is edited.
  assert.match(legacy, /Martin Jeker/);
  const inappropriate = architectureNotes.replace(
    "Studiojeker unterstützt",
    "Ich bin Martin Jeker. Studiojeker unterstützt",
  );
  assert.throws(() => importedDraft(inappropriate), /anderen Absender im Text/);
});

test("Neue lokale Mailvorlage ist persönlich, nennt Nora und bleibt ein Entwurf", async () => {
  const generated = await generateDraft({
    ...architectureContact,
    notes: "",
    hook: "Dokumentierte Projektvisualisierung für ein neues Wohnhaus.",
  });
  assert.ok(generated.body.length >= 650);
  assert.match(generated.body, /Ich bin Nora Jeker/);
  assert.match(generated.body, /Beispiel Architekten AG/);
  assert.match(generated.body, /Projektvisualisierung für ein neues Wohnhaus/);
  assert.doesNotMatch(generated.body, /Martin Jeker/);
  assert.match(generated.body, /unverbindlichen Austausch/);
});

test("Versand- und Freigabesperre für alte Martin-Mailtexte", () => {
  assert.throws(
    () => assertNoraMailText("Guten Tag\n\nFreundliche Grüsse\nMartin Jeker"),
    /statt Nora/,
  );
  assert.throws(
    () => assertNoraMailText("Ich bin Martin Jeker, melde mich aus Zuchwil."),
    /statt Nora/,
  );
  assert.doesNotThrow(() =>
    assertNoraMailText("Guten Tag\n\nBeste Grüsse\nNora Jeker"),
  );
});

test("Nora correction preserves greeting and personalised content", () => {
  const body =
    "Guten Tag Marcel Müller\n\nich bin Martin Jeker von Studiojeker GmbH und melde mich mit einer Idee.\nMartin Jeker hat Ihr Projekt fotografiert.";
  const fixed = noraSenderText(body);
  assert.equal(
    fixed,
    body.replace("ich bin Martin Jeker", "ich bin Nora Jeker"),
  );
  assert.equal(noraSenderText(fixed), fixed);
  assert.equal(
    noraSenderText("Guten Tag Martin Jeker"),
    "Guten Tag Martin Jeker",
  );
  assert.equal(
    noraSenderText("Ich bin Martin Jeker von Studiojeker GmbH."),
    "Ich bin Nora Jeker von Studiojeker GmbH.",
  );
});

test("Nora correction also upgrades the known legacy closing", () => {
  assert.equal(
    noraSenderText("Beste Grüsse\nMartin Jeker\nStudiojeker GmbH"),
    "Beste Grüsse\nNora Jeker\nStudiojeker GmbH",
  );
});
