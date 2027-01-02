import type { Data } from "swissqrbill/types";
import { cents, decimal } from "./money";

/**
 * Swiss QR Code nach den Implementation Guidelines QR-Rechnung 2.4 (SIX, gültig ab
 * 14.11.2026). Der Inhalt wird hier unabhängig von der Zeichenbibliothek geprüft;
 * vor dem Abschluss einer Rechnung muss die Prüfung ohne Befund sein.
 */
export type Address = {
  name: string;
  street: string;
  houseNumber: string;
  zip: string;
  city: string;
  country: string;
};
export const cleanIban = (value: string) =>
  value.replace(/\s/g, "").toUpperCase();
function mod97(value: string) {
  const digits = [...value]
    .map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c))
    .join("");
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest;
}
export function ibanValid(value: string) {
  const iban = cleanIban(value);
  return (
    /^(CH|LI)\d{7}[0-9A-Z]{12}$/.test(iban) &&
    mod97(iban.slice(4) + iban.slice(0, 4)) === 1
  );
}
/** QR-IBAN: Institutsnummer 30000 bis 31999. */
export function isQrIban(value: string) {
  const iid = Number(cleanIban(value).slice(4, 9));
  return iid >= 30000 && iid <= 31999;
}
export function mod10(digits: string) {
  const table = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];
  let carry = 0;
  for (const digit of digits) carry = table[(carry + Number(digit)) % 10];
  return String((10 - carry) % 10);
}
/** QR-IBAN verlangt die 27-stellige QR-Referenz, die normale IBAN die Creditor Reference. */
export function paymentReference(iban: string, number: string) {
  if (isQrIban(iban)) {
    const digits = number.replace(/\D/g, "").padStart(26, "0");
    if (digits.length !== 26) throw new Error("Rechnungsnummer zu lang.");
    return digits + mod10(digits);
  }
  const body = number.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!body || body.length > 21) throw new Error("Rechnungsnummer zu lang.");
  return `RF${String(98 - mod97(`${body}RF00`)).padStart(2, "0")}${body}`;
}
/** iPhone und iPad setzen typografische Zeichen, die im QR-Code nicht erlaubt sind. */
const printable = (v: string) =>
  v.normalize("NFC").replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201C-\u201F]/g, '"').replace(/[\u2010-\u2015]/g, "-").replace(/\u2026/g, "...").trim();
export function qrData(input: {
  iban: string;
  creditor: Address;
  debtor: Address;
  amount: string;
  reference: string;
  message: string;
}): Data {
  const party = (a: Address) => ({
    name: printable(a.name),
    address: printable(a.street),
    buildingNumber: printable(a.houseNumber) || undefined,
    zip: printable(a.zip),
    city: printable(a.city),
    country: a.country.trim().toUpperCase(),
  });
  return {
    currency: "CHF",
    amount: Number(input.amount), // nur zur Übergabe; geprüft wird der ausgegebene Text
    creditor: { ...party(input.creditor), account: cleanIban(input.iban) },
    debtor: party(input.debtor),
    reference: input.reference,
    message: printable(input.message),
  };
}
export function qrPayload(data: Data) {
  const party = (a?: Data["debtor"]) =>
    a
      ? ["S", a.name, a.address, String(a.buildingNumber ?? ""), String(a.zip), a.city, a.country]
      : ["", "", "", "", "", "", ""];
  return [
    "SPC", "0200", "1", data.creditor.account,
    ...party(data.creditor),
    ...party(),
    data.amount === undefined ? "" : data.amount.toFixed(2), data.currency,
    ...party(data.debtor),
    data.reference ? (data.reference.startsWith("RF") ? "SCOR" : "QRR") : "NON",
    data.reference ?? "", data.message ?? "", "EPD",
  ].join("\n");
}
const allowed =
  /^[\u0020-\u007E\u00A0-\u00FF\u0100-\u017F\u0218-\u021B\u20AC]*$/u;
/** Liefert verständliche Befunde. Leere Liste = gültig. */
export function validateQrPayload(payload: string, expectedAmount?: string) {
  const issues: string[] = [];
  const f = payload.split(/\r\n|\n/);
  const check = (ok: boolean, text: string) => {
    if (!ok) issues.push(text);
  };
  check(f.length >= 31 && f.length <= 34, "QR-Code: falsche Anzahl Angaben.");
  if (issues.length) return issues;
  check(Buffer.byteLength(payload, "utf8") <= 997, "QR-Code: Inhalt zu lang.");
  check(f.every((v) => allowed.test(v)), "QR-Code: nicht erlaubtes Zeichen in Adresse oder Mitteilung.");
  check(f.every((v) => v === v.trim()), "QR-Code: Leerzeichen am Rand einer Angabe.");
  check(f[0] === "SPC" && f[1] === "0200" && f[2] === "1", "QR-Code: falsche Kennung.");
  check(ibanValid(f[3]), "IBAN ist ungültig.");
  const party = (at: number, who: string) => {
    check(f[at] === "S", `${who}: Adresse muss strukturiert sein.`);
    check(f[at + 1].length >= 1 && f[at + 1].length <= 70, `${who}: Name fehlt oder ist länger als 70 Zeichen.`);
    check(f[at + 2].length <= 70, `${who}: Strasse ist länger als 70 Zeichen.`);
    check(f[at + 3].length <= 16, `${who}: Hausnummer ist länger als 16 Zeichen.`);
    check(f[at + 4].length >= 1 && f[at + 4].length <= 16, `${who}: PLZ fehlt oder ist zu lang.`);
    check(f[at + 5].length >= 1 && f[at + 5].length <= 35, `${who}: Ort fehlt oder ist länger als 35 Zeichen.`);
    check(/^[A-Z]{2}$/.test(f[at + 6]), `${who}: Land als zweistelliges Kürzel angeben.`);
  };
  party(4, "Zahlungsempfänger");
  check(f.slice(11, 18).every((v) => v === ""), "QR-Code: endgültiger Empfänger muss leer sein.");
  const amount = f[18];
  const amountOk = /^(0|[1-9]\d{0,8})\.\d{2}$/.test(amount) && cents(amount) >= 1n;
  check(amountOk, "Betrag muss zwischen 0.01 und 999’999’999.99 liegen.");
  if (amountOk && expectedAmount !== undefined)
    check(amount === decimal(cents(expectedAmount)), "Betrag im QR-Code weicht vom Rechnungsbetrag ab.");
  check(["CHF", "EUR"].includes(f[19]), "Währung muss CHF oder EUR sein.");
  if (f.slice(20, 27).some(Boolean)) party(20, "Rechnungsempfänger");
  const [type, reference] = [f[27], f[28]];
  if (type === "QRR") {
    check(isQrIban(f[3]) && f[19] === "CHF", "QR-Referenz verlangt eine QR-IBAN und CHF.");
    check(/^\d{27}$/.test(reference) && mod10(reference.slice(0, 26)) === reference[26], "QR-Referenz ist ungültig.");
  } else if (type === "SCOR") {
    check(!isQrIban(f[3]), "Zur QR-IBAN gehört eine QR-Referenz.");
    check(/^RF\d{2}[A-Z0-9]{1,21}$/.test(reference) && mod97(reference.slice(4) + reference.slice(0, 4)) === 1, "Referenz ist ungültig.");
  } else {
    check(type === "NON" && reference === "" && !isQrIban(f[3]), "Referenz passt nicht zum Konto.");
  }
  check(f[29].length + (f[31]?.length ?? 0) <= 140, "Mitteilung ist länger als 140 Zeichen.");
  check(f[30] === "EPD", "QR-Code: Abschluss fehlt.");
  return issues;
}
