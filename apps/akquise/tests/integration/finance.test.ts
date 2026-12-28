import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
const url = new URL(process.env.DATABASE_URL!);
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Nur lokale Testdatenbank.");
const schema = "finance_" + randomBytes(8).toString("hex");
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
process.env.FINANCE_MODULE_ENABLED = "true";
process.env.FINANCE_ORGANIZATIONS = "studiojeker,andere-firma";
const { db } = await import("../../lib/db");
const { saveOffer, offerAction, saveOrder, orderAction } = await import("../../lib/finance/sales");
const { saveInvoice, invoiceAction, billOrder, saveRecurring, createDueRecurring } = await import("../../lib/finance/invoices");
const { financeState, financeDashboard, financeExport } = await import("../../lib/finance/overview");
const { documentPdf } = await import("../../lib/finance/documents");
const { saveSettings, saveItem, saveBilling, setAccess, importCustomers, auditList, accessList } = await import("../../lib/finance/master");
const { today, addDays } = await import("../../lib/finance/labels");

const people: Record<string, string> = {};
const customers: Record<string, string> = {};
const now = today();
const text = { intro: "", notes: "", paymentTerms: "30 Tage netto" };
const row = (name: string, quantity: string, price: string, vatRate = "8.1", discount = "0") => ({ itemNumber: "", name, description: "", quantity, unit: "Stück", price, discount, vatRate });
const settings = {
  companyName: "Teststudio GmbH", street: "Beispielweg", houseNumber: "1", zip: "4500", city: "Solothurn", country: "CH", vatNumber: "CHE-123.456.789 MWST",
  iban: "CH44 3199 9123 0008 8901 2", bankName: "Testbank", email: "test@example.test", phone: "", website: "", paymentDays: 30, offerDays: 30,
  vatRates: ["8.1", "2.6", "3.8", "0"], paymentTerms: "30 Tage netto", offerNote: "", invoiceNote: "",
};
const billing = {
  customerNumber: "", billingName: "", addition: "", street: "Testgasse", houseNumber: "7", zip: "4600", city: "Olten", country: "CH", deliveryDiffers: false,
  deliveryName: "", deliveryStreet: "", deliveryHouse: "", deliveryZip: "", deliveryCity: "", deliveryCountry: "CH", invoiceEmail: "", vatNumber: "", paymentDays: null,
};
const invoiceBy = async (id: string, person = "manager") => (await financeState(people[person])).invoices.find((i) => i.id === id)!;
const orderBy = async (id: string, person = "manager") => (await financeState(people[person])).orders.find((o) => o.id === id)!;
const act = async (id: string, action: string, body: object = {}) => invoiceAction(people.manager, id, action, { revision: (await invoiceBy(id)).revision, ...body });
const pay = (id: string, amount: string, requestKey: string = randomUUID()) => invoiceAction(people.manager, id, "payment", { paidOn: now, amount, note: "", requestKey });
const newOrder = async (lines: object[], discount = "0") =>
  (await saveOrder(people.editor, { data: { customerId: customers.muster, title: "Projekt", notes: "", paymentTerms: "", orderedOn: now, startsOn: null, dueOn: null, responsibleId: null, projectKind: "", projectId: "", discount, lines } })).id;
const bill = async (orderId: string, body: object) => (await billOrder(people.editor, orderId, { revision: (await orderBy(orderId)).revision, ...body })).invoiceId;

before(async () => {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: { ...process.env, NODE_TEST_CONTEXT: undefined }, stdio: "pipe", timeout: 30000 });
  await db.studioOrganization.create({ data: { id: "andere-firma", name: "Andere Firma", brand: {} } });
  await db.studioOrganization.upsert({ where: { id: "studiojeker" }, create: { id: "studiojeker", name: "Studiojeker", brand: {} }, update: {} });
  for (const [key, organizationId, role] of [["manager", "studiojeker", "MANAGER"], ["editor", "studiojeker", "EDITOR"], ["viewer", "studiojeker", "VIEWER"], ["none", "", ""], ["foreign", "andere-firma", "MANAGER"]] as const) {
    people[key] = (await db.user.create({ data: { name: key, email: `${key}@example.test`, passwordHash: "x" } })).id;
    if (role) await db.financeAccess.create({ data: { userId: people[key], organizationId, role } });
  }
  customers.muster = (await db.customer.create({ data: { name: "Muster AG" } })).id;
  customers.leer = (await db.customer.create({ data: { name: "Ohne Adresse AG" } })).id;
  customers.fremd = (await db.customer.create({ data: { name: "Fremdkunde AG", organizationId: "andere-firma" } })).id;
  await saveBilling(people.editor, customers.muster, { revision: 0, data: billing });
  await saveBilling(people.foreign, customers.fremd, { revision: 0, data: billing });
  for (const person of ["manager", "foreign"]) await saveSettings(people[person], { revision: (await financeState(people[person])).settings.revision, data: settings });
});
after(async () => {
  await db.$disconnect();
  const cleanup = new PrismaClient({ datasourceUrl: url.toString() });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  await cleanup.$disconnect();
});

test("Ablauf: Offerte, Annahme, Auftrag, Teil- und Schlussrechnung, Zahlungen, Dashboard", async () => {
  const data = { ...text, customerId: customers.muster, title: "Website und Fotos", issuedOn: now, validUntil: addDays(now, 30), discount: "5", lines: [row("Fototag", "2", "1200", "8.1", "10"), row("Drucksachen", "1", "500", "2.6"), row("Bearbeitung", "4", "150")] };
  const offer = (await saveOffer(people.editor, { data })) as { id: string; number: string; revision: number; total: string };
  assert.match(offer.number, /^OF-\d{4}-0001$/);
  assert.equal(offer.total, "3321.73");
  const draft = await documentPdf(people.viewer, "OFFER", offer.id);
  assert.equal(draft.pdf.subarray(0, 5).toString(), "%PDF-");
  await assert.rejects(offerAction(people.editor, offer.id, "accept", { revision: 1 }), /versendete/);
  await offerAction(people.editor, offer.id, "send", { revision: 1 });
  await assert.rejects(saveOffer(people.editor, { revision: 2, data }, offer.id), /bereits versendet/);
  await assert.rejects(offerAction(people.editor, offer.id, "accept", { revision: 1 }), /inzwischen geändert/);
  await offerAction(people.editor, offer.id, "accept", { revision: 2 });
  // Doppelklick: beide Anfragen enden beim selben Auftrag.
  const converted = await Promise.all([1, 2, 3].map(() => offerAction(people.editor, offer.id, "convert", { revision: 3 }))) as { orderId: string }[];
  assert.equal(new Set(converted.map((c) => c.orderId)).size, 1);
  assert.equal(await db.financeOrder.count({ where: { offerId: offer.id } }), 1);
  const orderId = converted[0].orderId;
  const order = await orderBy(orderId);
  assert.equal(order.net, "3097.00");
  await orderAction(people.editor, orderId, "confirm", { revision: order.revision });

  const deposit = await bill(orderId, { mode: "DEPOSIT", percent: "30" });
  assert.equal((await invoiceBy(deposit)).net, "929.10");
  await act(deposit, "finalize");
  const photo = order.lines.find((l) => l.name === "Fototag")!;
  const partial = await bill(orderId, { mode: "PARTIAL", quantities: { [photo.id]: "1" } });
  assert.equal((await invoiceBy(partial)).net, "1026.00");
  await act(partial, "finalize");
  await assert.rejects(bill(orderId, { mode: "PARTIAL", quantities: { [photo.id]: "2" } }), /nur noch 1/);
  const closing = await bill(orderId, { mode: "REST" });
  const last = await invoiceBy(closing);
  assert.equal(last.kind, "CLOSING");
  assert.equal(last.net, "1141.90", "3097.00 - 929.10 - 1026.00");
  assert.equal((await orderBy(orderId)).billing.remaining, "0.00");
  await assert.rejects(bill(orderId, { mode: "REST" }), /vollständig verrechnet/);
  await assert.rejects(bill(orderId, { mode: "DEPOSIT", percent: "1" }), /vollständig verrechnet/);
  await act(closing, "finalize");
  const numbers = (await financeState(people.manager)).invoices.map((i) => i.number).sort();
  assert.deepEqual(numbers.map((n) => n!.slice(-4)), ["0001", "0002", "0003"]);

  const total = (await invoiceBy(partial)).total;
  await pay(partial, "500");
  let state = await invoiceBy(partial);
  assert.equal(state.balance.state, "PARTIAL");
  assert.equal(state.balance.open, (Number(total) - 500).toFixed(2));
  await assert.rejects(pay(partial, total), /Offen sind nur noch/);
  const key = randomUUID();
  await Promise.all([pay(partial, state.balance.open, key), pay(partial, state.balance.open, key)]);
  state = await invoiceBy(partial);
  assert.equal(state.balance.state, "PAID");
  assert.equal(state.payments.length, 2, "Wiederholtes Absenden erfasst die Zahlung nur einmal");

  const board = await financeDashboard(people.viewer, { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` });
  assert.equal(board.period.revenue, "3097.00");
  assert.equal(board.period.payments, total);
  assert.equal(board.now.open.count, 2);
  assert.equal(board.months.length, 12);
  assert.equal(board.months.find((m) => m.month === now.slice(0, 7))!.revenue, "3097.00");
  const all = await db.financeInvoice.findMany({ where: { orderId } });
  assert.equal(board.period.volume, all.reduce((a, i) => a.add(i.total), all[0].total.mul(0)).toFixed(2));
  assert.equal((await financeDashboard(people.viewer, { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31`, customer: customers.leer })).period.revenue, "0.00");

  if (process.env.FINANCE_PDF_DIR) {
    mkdirSync(process.env.FINANCE_PDF_DIR, { recursive: true });
    for (const [kind, id] of [["OFFER", offer.id], ["ORDER", orderId], ["INVOICE", deposit], ["INVOICE", closing]] as const) {
      const { pdf, name } = await documentPdf(people.viewer, kind, id);
      writeFileSync(`${process.env.FINANCE_PDF_DIR}/${name}.pdf`, pdf);
    }
  }
});

test("Abgeschlossene Belege sind auch direkt in der Datenbank gesperrt", async () => {
  const invoice = await db.financeInvoice.findFirstOrThrow({ where: { status: "FINAL", kind: "CLOSING" }, include: { lines: true } });
  await assert.rejects(saveInvoice(people.editor, { revision: invoice.revision, data: { ...text, customerId: customers.muster, title: "x", servicePeriod: "", issuedOn: now, dueOn: now, discount: "0", lines: [] } }, invoice.id), /gesperrt/);
  await assert.rejects(act(invoice.id, "delete"), /nicht gelöscht/);
  await assert.rejects(db.financeInvoice.update({ where: { id: invoice.id }, data: { total: "1", net: "1", vat: "0" } }));
  await assert.rejects(db.financeInvoice.update({ where: { id: invoice.id }, data: { status: "DRAFT" } }));
  await assert.rejects(db.financeInvoice.delete({ where: { id: invoice.id } }));
  await assert.rejects(db.financeLine.update({ where: { id: invoice.lines[0].id }, data: { name: "Anders" } }));
  await assert.rejects(db.financeLine.deleteMany({ where: { invoiceId: invoice.id } }));
  const document = await db.financeDocument.findFirstOrThrow({ where: { kind: "INVOICE" } });
  await assert.rejects(db.financeDocument.update({ where: { id: document.id }, data: { number: "X" } }));
  await assert.rejects(db.financeDocument.delete({ where: { id: document.id } }));
  await assert.rejects(db.financePayment.deleteMany({}));
  await assert.rejects(db.financeAudit.deleteMany({}));
  // Wer Stammdaten ändert, verändert keine alten Belege.
  const before = await documentPdf(people.viewer, "INVOICE", invoice.id);
  await saveBilling(people.editor, customers.muster, { revision: 1, data: { ...billing, street: "Neue Strasse" } });
  assert.deepEqual((await documentPdf(people.viewer, "INVOICE", invoice.id)).pdf, before.pdf);
});

test("Storno und Gutschrift: nachvollziehbar, auf den Rappen, ohne doppelte Verrechnung", async () => {
  const orderId = await newOrder([row("Leistung", "3", "333.33"), row("Druck", "1", "99.95", "2.6")]);
  const first = await bill(orderId, { mode: "DEPOSIT", amount: "300" });
  await act(first, "finalize");
  const closing = await bill(orderId, { mode: "REST" });
  await assert.rejects(act(first, "credit", { reason: "Fehler" }), /Schlussrechnung/);
  await act(closing, "finalize");
  await assert.rejects(act(closing, "credit", { reason: "" }));
  const part = (await act(closing, "credit", { amount: "100", reason: "Preisnachlass" })) as { invoiceId: string };
  await act(part.invoiceId, "finalize");
  assert.equal((await invoiceBy(part.invoiceId)).number!.slice(0, 3), "GS-");
  assert.equal((await orderBy(orderId)).billing.remaining, "0.00", "Ein Nachlass gibt keine Leistung frei");
  const rest = (await act(closing, "credit", { reason: "Storno" })) as { invoiceId: string };
  await assert.rejects(act(closing, "credit", { reason: "Nochmals" }), /vollständig gutgeschrieben/);
  await act(rest.invoiceId, "finalize");
  const voided = await invoiceBy(closing);
  assert.equal(voided.balance.state, "VOID");
  assert.equal(voided.balance.open, "0.00");
  assert.equal(voided.balance.credited, voided.total);
  assert.equal((await orderBy(orderId)).billing.billed, "300.00");
  const again = await bill(orderId, { mode: "REST" });
  assert.equal((await invoiceBy(again)).net, voided.net);
  await act(again, "delete");
  assert.equal((await orderBy(orderId)).billing.billed, "300.00");
  await act(first, "credit", { reason: "Storno Akonto" }).then((c) => act((c as { invoiceId: string }).invoiceId, "finalize"));
  const direct = await bill(orderId, { mode: "REST" });
  assert.equal((await invoiceBy(direct)).kind, "SINGLE");
  assert.equal((await invoiceBy(direct)).net, "1099.94");
});

test("Doppelte Rechnungsstellung ist auch bei gleichzeitigen Klicks ausgeschlossen", async () => {
  const orderId = await newOrder([row("Leistung", "1", "1000")]);
  const revision = (await orderBy(orderId)).revision;
  const results = await Promise.allSettled([1, 2, 3, 4].map(() => billOrder(people.editor, orderId, { revision, mode: "REST" })));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const id = (await db.financeInvoice.findFirstOrThrow({ where: { orderId } })).id;
  const invoice = await invoiceBy(id);
  const finals = await Promise.allSettled([1, 2, 3].map(() => invoiceAction(people.manager, id, "finalize", { revision: invoice.revision })));
  assert.equal(finals.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(orderAction(people.editor, orderId, "cancel", { revision: (await orderBy(orderId)).revision }), /bestehen Rechnungen/);
  const order = await orderBy(orderId);
  await assert.rejects(saveOrder(people.editor, { revision: order.revision, data: { customerId: customers.muster, title: "Projekt", notes: "", paymentTerms: "", orderedOn: now, startsOn: null, dueOn: null, responsibleId: null, projectKind: "", projectId: "", discount: "0", lines: [row("Leistung", "2", "1000")] } }, orderId), /gesperrt/);
  // Texte und Termine bleiben änderbar, ohne die Zuordnung der Positionen zu verlieren.
  await saveOrder(people.editor, { revision: order.revision, data: { customerId: customers.muster, title: "Neuer Titel", notes: "", paymentTerms: "", orderedOn: now, startsOn: null, dueOn: null, responsibleId: people.editor, projectKind: "", projectId: "", discount: "0", lines: [row("Leistung", "1.000", "1000.00")] } }, orderId);
  assert.deepEqual((await orderBy(orderId)).lines.map((l) => l.id), order.lines.map((l) => l.id));
});

test("Akonto plus Teilrechnung übersteigt nie den Auftrag; Rundungen gehen in der Schlussrechnung auf", async () => {
  const orderId = await newOrder([row("Stunden", "3", "33.35", "8.1", "3.5")], "7.25");
  const line = (await orderBy(orderId)).lines[0].id;
  for (const quantity of ["0.333", "1.111"]) await act(await bill(orderId, { mode: "PARTIAL", quantities: { [line]: quantity } }), "finalize");
  await bill(orderId, { mode: "DEPOSIT", percent: "40" });
  await assert.rejects(bill(orderId, { mode: "PARTIAL", quantities: { [line]: "1.556" } }), /Schlussrechnung/);
  await assert.rejects(bill(orderId, { mode: "DEPOSIT", percent: "90" }), /übersteigt/);
  await act(await bill(orderId, { mode: "REST" }), "finalize");
  const order = await orderBy(orderId);
  assert.equal(order.billing.remaining, "0.00");
  assert.equal(order.billing.billed, order.net);
});

test("Rechte: Rolle und Firma werden auf dem Server geprüft", async () => {
  await assert.rejects(financeState(people.none), /keinen Zugriff/);
  await assert.rejects(financeDashboard(people.none, { from: now, to: now }), /keinen Zugriff/);
  const offer = { data: { ...text, customerId: customers.muster, title: "x", issuedOn: now, validUntil: now, discount: "0", lines: [] } };
  await assert.rejects(saveOffer(people.viewer, offer), /nur ansehen/);
  const invoice = await db.financeInvoice.findFirstOrThrow({ where: { status: "FINAL", organizationId: "studiojeker", voidedAt: null, kind: "SINGLE" } });
  const revision = invoice.revision;
  for (const [action, body] of [["finalize", { revision }], ["credit", { revision, reason: "Test" }], ["payment", { paidOn: now, amount: "1", note: "", requestKey: randomUUID() }], ["reminder", { revision }]] as const)
    await assert.rejects(invoiceAction(people.editor, invoice.id, action, body), /Finanzverantwortung/, action);
  await assert.rejects(financeExport(people.editor, "open"), /Finanzverantwortung/);
  await assert.rejects(auditList(people.viewer), /Finanzverantwortung/);
  await assert.rejects(setAccess(people.editor, { userId: people.editor, role: "MANAGER" }), /Finanzverantwortung/);
  await assert.rejects(setAccess(people.manager, { userId: people.manager, role: "VIEWER" }), /Mindestens eine/);

  // Fremde Firma: nichts lesen, nichts ändern, nichts verknüpfen.
  const foreign = await financeState(people.foreign);
  assert.equal(foreign.invoices.length + foreign.offers.length + foreign.orders.length + foreign.items.length, 0);
  assert.deepEqual(foreign.customers.map((c) => c.name), ["Fremdkunde AG"]);
  for (const kind of ["OFFER", "ORDER", "INVOICE"]) {
    const { entityId } = await db.financeDocument.findFirstOrThrow({ where: { kind } });
    await assert.rejects(documentPdf(people.foreign, kind, entityId), /nicht gefunden/);
  }
  await assert.rejects(invoiceAction(people.foreign, invoice.id, "payment", { paidOn: now, amount: "1", note: "", requestKey: randomUUID() }), /nicht gefunden/);
  await assert.rejects(saveOffer(people.foreign, offer), /nicht gefunden/);
  await assert.rejects(saveBilling(people.foreign, customers.muster, { revision: 0, data: billing }), /nicht gefunden/);
  await assert.rejects(setAccess(people.foreign, { userId: people.viewer, role: "" }), /nicht gefunden/);
  assert.ok(!(await accessList(people.foreign)).some((u) => u.id === people.manager));
  // Selbst mit fehlerhaftem Code verweigert die Datenbank den Verweis über Firmen hinweg.
  await assert.rejects(db.financeOffer.create({ data: { organizationId: "andere-firma", number: "X", customerId: customers.muster, title: "", issuedOn: new Date(), validUntil: new Date(), createdBy: "x" } }));
  await assert.rejects(db.financePayment.create({ data: { organizationId: "andere-firma", invoiceId: invoice.id, paidOn: new Date(), amount: "1", requestKey: "fremdzugriff", createdBy: "x" } }));
  // Eigene Nummernkreise je Firma.
  const own = (await saveOffer(people.foreign, { data: { ...offer.data, customerId: customers.fremd } })) as { number: string };
  assert.match(own.number, /-0001$/);
  // Nicht freigeschaltete Firma und ausgeschaltetes Modul.
  process.env.FINANCE_ORGANIZATIONS = "studiojeker";
  await assert.rejects(financeState(people.foreign), /keinen Zugriff/);
  process.env.FINANCE_ORGANIZATIONS = "studiojeker,andere-firma";
  process.env.FINANCE_MODULE_ENABLED = "false";
  await assert.rejects(financeState(people.manager), /Nicht gefunden/);
  process.env.FINANCE_MODULE_ENABLED = "true";
});

test("Abschluss nur mit vollständigen Angaben", async () => {
  const make = async (customerId: string, patch = {}) =>
    ((await saveInvoice(people.editor, { data: { ...text, customerId, title: "Einzelrechnung", servicePeriod: "", issuedOn: now, dueOn: addDays(now, 30), discount: "0", lines: [row("Leistung", "1", "100")], ...patch } })) as { id: string }).id;
  await assert.rejects(act(await make(customers.leer), "finalize"), /Rechnungsadresse von Ohne Adresse AG/);
  await assert.rejects(act(await make(customers.muster, { lines: [] }), "finalize"), /mindestens eine Position/);
  await assert.rejects(act(await make(customers.muster, { issuedOn: addDays(now, 2) }), "finalize"), /Zukunft/);
  await assert.rejects(make(customers.muster, { lines: [row("x", "1", "100", "7.7")] }), /nicht hinterlegt/);
  await assert.rejects(make(customers.muster, { lines: [row("x", "-1", "100")] }));
  const before = await db.financeSequence.findFirstOrThrow({ where: { organizationId: "studiojeker", kind: "INVOICE" } });
  const long = await make(customers.muster);
  await db.financeCustomer.update({ where: { customerId: customers.muster }, data: { city: "你好" } });
  await assert.rejects(act(long, "finalize"), /QR-Rechnung nicht möglich/);
  await db.financeCustomer.update({ where: { customerId: customers.muster }, data: { city: "Olten" } });
  const after = await db.financeSequence.findFirstOrThrow({ where: { organizationId: "studiojeker", kind: "INVOICE" } });
  assert.equal(after.last, before.last, "Ein gescheiterter Abschluss verbraucht keine Nummer");
  assert.equal((await invoiceBy(long)).number, null);
});

test("Überfällig, Mahnstufen und Export", async () => {
  const id = ((await saveInvoice(people.editor, { data: { ...text, customerId: customers.muster, title: "Alt", servicePeriod: "", issuedOn: addDays(now, -60), dueOn: addDays(now, -30), discount: "0", lines: [row("=HYPERLINK()", "1", "200")] } })) as { id: string }).id;
  await act(id, "finalize");
  let invoice = await invoiceBy(id);
  assert.equal(invoice.balance.state, "OVERDUE");
  assert.equal(invoice.balance.overdueDays, 30);
  assert.deepEqual(invoice.reminder, { level: 1, suggested: true });
  await pay(id, "50");
  await act(id, "reminder");
  invoice = await invoiceBy(id);
  assert.equal(invoice.reminders[0].openAmount, "166.20");
  assert.deepEqual(invoice.reminder, { level: 2, suggested: false }, "Nächste Stufe erst nach Ablauf der Frist vorschlagen");
  const pdf = await documentPdf(people.viewer, "REMINDER", invoice.reminders[0].id);
  assert.equal(pdf.name.startsWith("Zahlungserinnerung RE-"), true);
  if (process.env.FINANCE_PDF_DIR) writeFileSync(`${process.env.FINANCE_PDF_DIR}/${pdf.name}.pdf`, pdf.pdf);
  const payment = invoice.payments[0];
  await invoiceAction(people.manager, id, "void-payment", { paymentId: payment.id, reason: "Falsche Rechnung" });
  assert.equal((await invoiceBy(id)).balance.open, "216.20");
  const open = await financeExport(people.manager, "open");
  assert.ok(open.text.includes(invoice.number!) && open.text.startsWith("\uFEFFRechnungsnummer;"));
  assert.ok((await financeExport(people.manager, "payments")).text.includes("Falsche Rechnung"));
  assert.ok((await financeExport(people.manager, "invoices")).text.includes(";8.10;"));
});

test("Abonnement: je Periode genau ein Entwurf, auch bei Wiederholung und gleichzeitigem Aufruf", async () => {
  const start = addDays(now, -70);
  const data = { customerId: customers.muster, title: "Betreuung", notes: "", months: 1, startsOn: start, endsOn: null, active: true, discount: "0", lines: [row("Monatsbetreuung", "1", "490")] };
  const { id } = await saveRecurring(people.editor, { data });
  const results = await Promise.all([createDueRecurring(people.editor), createDueRecurring(people.editor)]);
  assert.equal(results.reduce((a, r) => a + r.created, 0), 3);
  const drafts = await db.financeInvoice.findMany({ where: { recurringId: id } });
  assert.ok(drafts.every((d) => d.status === "DRAFT" && !d.sentAt && !d.number));
  assert.equal((await createDueRecurring(people.editor)).created, 0);
  const plan = (await financeState(people.manager)).recurring.find((r) => r.id === id)!;
  assert.ok(plan.nextOn > now);
  await saveRecurring(people.editor, { revision: plan.revision, data: { ...data, months: 3 } }, id);
  assert.equal((await createDueRecurring(people.editor)).created, 0, "Neuer Rhythmus verrechnet nichts doppelt");
});

test("Stammdaten: Katalog, Kundenimport mit Vorschau, Protokoll ohne Kontodaten", async () => {
  const item = { number: "FO-01", name: "Fototag", description: "", unit: "Tag", price: "1450", vatRate: "8.1", category: "Fotografie" };
  await saveItem(people.editor, { data: item });
  await assert.rejects(saveItem(people.editor, { data: item }), /bereits vergeben/);
  const list = "Firma;Strasse;PLZ;Ort;Kundennummer;E-Mail\nNeue AG;Hauptstrasse 12a;4500;Solothurn;K-1;info@example.test\nneue ag;X;1;Y;;\nOhne Adresse AG;Weg 3;3000;Bern;K-2;\nMuster AG;Anders 1;1;Z;;\nKaputt AG;Weg 1;1;Z;K-1;";
  const preview = await importCustomers(people.manager, { text: list, confirm: false });
  assert.deepEqual([preview.created, preview.updated, preview.skipped], [1, 1, 3]);
  assert.equal(await db.customer.count({ where: { name: "Neue AG" } }), 0, "Die Vorschau schreibt nichts");
  await importCustomers(people.manager, { text: list, confirm: true });
  const created = await db.customer.findFirstOrThrow({ where: { name: "Neue AG" }, include: { billing: true } });
  assert.deepEqual([created.billing!.street, created.billing!.houseNumber], ["Hauptstrasse", "12a"]);
  assert.equal((await importCustomers(people.manager, { text: list, confirm: true })).created, 0);
  const audit = JSON.stringify(await auditList(people.manager));
  assert.ok(audit.includes("SETTINGS_UPDATED") && !audit.includes("CH44"));
  await assert.rejects(async () => saveSettings(people.manager, { revision: 2, data: { ...settings, iban: "CH00" } }), /ungültig/);
});
