import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { allocate, calculate, cents, decimal, money, parseMoney, units } from "../lib/finance/money";
import { cleanIban, ibanValid, isQrIban, mod10, paymentReference, qrData, qrPayload, validateQrPayload } from "../lib/finance/qr";
import { addMonths, daysBetween } from "../lib/finance/labels";
import { billingState } from "../lib/finance/billing";
import { financeGroup, workspaceGroups, workspaceGroup } from "../lib/workspace-navigation";
import { csv } from "../lib/finance/overview";

const item = (quantity: string, price: string, vatRate = "8.1", discount = "0") => ({ quantity, price, vatRate, discount });
test("Beträge werden exakt gerechnet, auch wo Gleitkomma scheitert", () => {
  assert.equal(calculate([item("3", "0.10")]).net, "0.30");
  assert.equal(calculate([item("0.333", "100")]).lines[0], "33.30");
  assert.equal(calculate([item("1.5", "0.01")]).lines[0], "0.02", "0.015 wird aufgerundet");
  assert.throws(() => units("1.005", 2), /Nachkommastellen/);
  assert.throws(() => units("1e5", 2));
  assert.throws(() => units("", 2));
  assert.equal(calculate([item("999999", "999.99")]).net, "999989000.01");
});
test("MWST je Satz, Positions- und Gesamtrabatt", () => {
  const t = calculate([item("2", "1200", "8.1", "10"), item("1", "500", "2.6"), item("4", "150", "8.1")], "5");
  assert.deepEqual(t.lines, ["2160.00", "500.00", "600.00"]);
  assert.equal(t.subtotal, "3260.00");
  assert.equal(t.discountAmount, "163.00");
  assert.deepEqual(t.groups, [{ rate: "8.10", net: "2622.00", vat: "212.38" }, { rate: "2.60", net: "475.00", vat: "12.35" }]);
  assert.equal(t.net, "3097.00");
  assert.equal(t.total, "3321.73");
});
test("Abzüge werden nicht rabattiert; Aufteilung verliert keinen Rappen", () => {
  const t = calculate([item("1", "1000"), { ...item("1", "-300"), kind: "ADJUSTMENT" as const }], "10");
  assert.equal(t.net, "600.00");
  const parts = allocate(100n, [1n, 1n, 1n]);
  assert.deepEqual(parts, [34n, 33n, 33n]);
  for (let i = 1n; i < 500n; i++) assert.equal(allocate(i * 7n, [i, 3n, 91n]).reduce((a, b) => a + b, 0n), i * 7n);
});
test("Schreibweisen", () => {
  assert.equal(money("1234567.5"), "1’234’567.50");
  assert.equal(money("-950"), "-950.00");
  assert.equal(parseMoney(" 1’250,50 "), "1250.50");
  assert.equal(decimal(cents("-0.05")), "-0.05");
});
test("Abo-Rhythmus ab Ausgangstag, Tage über die Zeitumstellung", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2027-01-31", 2), "2027-03-31");
  assert.equal(addMonths("2026-11-30", 3), "2027-02-28");
  assert.equal(daysBetween("2027-03-27", "2027-03-29"), 2);
});

const creditor = { name: "Muster Studio GmbH", street: "Beispielweg", houseNumber: "1", zip: "4500", city: "Solothurn", country: "CH" };
const debtor = { name: "Bäckerei Žičko & Söhne", street: "Rue de l’Été", houseNumber: "12a", zip: "2502", city: "Biel/Bienne", country: "CH" };
const qrIban = "CH44 3199 9123 0008 8901 2";
const iban = "CH58 0079 1123 0008 8901 2";
const make = (account: string, amount = "1949.75", reference = paymentReference(account, "RE-2026-0042")) =>
  qrData({ iban: account, creditor, debtor, amount, reference, message: "Rechnung RE-2026-0042" });
test("IBAN, QR-IBAN und Referenzen nach SIX", () => {
  assert.ok(ibanValid(qrIban) && isQrIban(qrIban));
  assert.ok(ibanValid(iban) && !isQrIban(iban));
  assert.ok(!ibanValid("CH58 0079 1123 0008 8901 3"));
  assert.ok(!ibanValid("DE89 3704 0044 0532 0130 00"));
  // Prüfziffer aus dem veröffentlichten SIX-Beispiel 21 00000 00003 13947 14300 09017
  assert.equal(mod10("21000000000313947143000901"), "7");
  assert.equal(paymentReference(qrIban, "RE-2026-0042"), "0".repeat(18) + "20260042" + mod10("0".repeat(18) + "20260042"));
  assert.match(paymentReference(iban, "RE-2026-0042"), /^RF\d{2}RE20260042$/);
});
test("QR-Inhalt: gültig für beide Kontoarten und gleich wie der gedruckte Code", async () => {
  // Der Code im PDF entsteht in der Bibliothek. Beide Wege müssen denselben Inhalt liefern.
  const library = await import(pathToFileURL(resolve("node_modules/swissqrbill/lib/esm/shared/qr-code.js")).href);
  for (const account of [qrIban, iban]) {
    const data = make(account);
    const payload = qrPayload(data);
    assert.deepEqual(validateQrPayload(payload, "1949.75"), []);
    let printed = "";
    const { qrcodegen } = await import(pathToFileURL(resolve("node_modules/swissqrbill/lib/esm/shared/qr-code-generator.js")).href);
    const original = qrcodegen.QrSegment.makeSegments;
    qrcodegen.QrSegment.makeSegments = (text: string) => { printed = text; return original(text); };
    library.renderQRCode(data, 130, () => {});
    qrcodegen.QrSegment.makeSegments = original;
    assert.equal(printed, payload);
  }
});
test("QR-Inhalt: Fehler werden erkannt", () => {
  const fields = qrPayload(make(qrIban)).split("\n");
  const broken = (at: number, value: string, expected: RegExp, amount?: string) => {
    const copy = [...fields];
    copy[at] = value;
    assert.match(validateQrPayload(copy.join("\n"), amount).join(" "), expected);
  };
  broken(3, cleanIban(iban), /QR-Referenz verlangt/);
  broken(4, "K", /strukturiert/);
  broken(5, "", /Name fehlt/);
  broken(9, "", /Ort fehlt/);
  broken(18, "0.00", /Betrag/);
  broken(18, "1949.7", /Betrag/);
  broken(18, "1949.76", /weicht/, "1949.75");
  broken(19, "USD", /Währung/);
  broken(28, "0".repeat(26) + "5", /Referenz ist ungültig/);
  broken(27, "NON", /Referenz passt nicht/);
  broken(29, "x".repeat(141), /140/);
  broken(29, "Zahlung 你好", /nicht erlaubtes Zeichen/);
  broken(30, "END", /Abschluss/);
});
test("Abrechnungsstand: Akonto und Teilrechnung", () => {
  const order = { discount: "0", lines: [{ id: "a", name: "A", ...item("10", "100") }, { id: "b", name: "B", ...item("1", "500", "2.6") }] };
  const state = billingState(order, [
    { kind: "DEPOSIT", voidedAt: null, vatGroups: [{ rate: "8.10", net: "300.00", vat: "24.30" }], lines: [] },
    { kind: "PARTIAL", voidedAt: null, vatGroups: [{ rate: "8.10", net: "400.00", vat: "32.40" }], lines: [{ orderLineId: "a", quantity: "4" }] },
    { kind: "PARTIAL", voidedAt: "2026-01-01", vatGroups: [{ rate: "8.10", net: "100.00", vat: "8.10" }], lines: [{ orderLineId: "a", quantity: "1" }] },
    { kind: "CREDIT", voidedAt: null, vatGroups: [{ rate: "8.10", net: "50.00", vat: "4.05" }], lines: [] },
  ]);
  assert.equal(state.net, "1500.00");
  assert.equal(state.billed, "700.00");
  assert.equal(state.remaining, "800.00");
  assert.equal(state.quantities.a, "6.000");
});
test("CSV: Schweizer Trennzeichen und Schutz vor Formeln", () => {
  assert.equal(csv([["a;b", "=1+1", "-5.00", '"x"']]), '\uFEFF"a;b";\'=1+1;-5.00;"""x"""\r\n');
});
test("Navigation: Finanzbereich ist eigenständig und nicht Teil der allgemeinen Navigation", () => {
  assert.deepEqual(financeGroup.sections.map((s) => s.label), ["Übersicht", "Offerten", "Aufträge", "Rechnungen", "Offene Posten", "Stammdaten"]);
  assert.ok(!workspaceGroups.includes(financeGroup));
  assert.equal(workspaceGroup("Rechnungen"), financeGroup);
});
