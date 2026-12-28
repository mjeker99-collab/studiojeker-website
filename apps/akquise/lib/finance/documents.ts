import { createHash } from "node:crypto";
import type { FinanceLine, FinanceSettings, Prisma } from "@prisma/client";
import { PolicyError } from "../policy";
import { db } from "../db";
import { financeContext, log, type Ctx, type Tx } from "./context";
import { kindLabels, reminderLabels, swissDate } from "./labels";
import { calculate, type VatGroup } from "./money";
import { renderPdf, type DocumentContent } from "./pdf";
import { qrData, type Address } from "./qr";
import { companyAddress, customerAddress, customerOf, lineInput, settingsOf, type CustomerWithBilling } from "./shared";
import type { InvoiceFull } from "./invoices";

const addressLines = (a: Address, addition = "") =>
  [a.name, addition, [a.street, a.houseNumber].filter(Boolean).join(" "), [a.zip, a.city].filter(Boolean).join(" "), a.country === "CH" ? "" : a.country].filter(Boolean);
const dayOf = (d: Date) => swissDate(d.toISOString());

type Base = { title: string; discount: Prisma.Decimal; customerId: string; organizationId: string; lines: FinanceLine[] };
function base(entity: Base, customer: CustomerWithBilling, s: FinanceSettings): Omit<DocumentContent, "type" | "number" | "meta" | "closing" | "totalLabel"> {
  const own = companyAddress(s);
  const sums = calculate(entity.lines.map((l) => ({ ...lineInput(l), kind: l.kind })), entity.discount.toString());
  const b = customer.billing;
  return {
    logo: entity.organizationId === "studiojeker",
    draft: false,
    title: entity.title,
    recipient: addressLines(customerAddress(customer), b?.addition),
    ...(b?.deliveryDiffers
      ? { delivery: addressLines({ name: b.deliveryName || customer.name, street: b.deliveryStreet, houseNumber: b.deliveryHouse, zip: b.deliveryZip, city: b.deliveryCity, country: b.deliveryCountry }) }
      : {}),
    intro: "",
    lines: entity.lines.map((l) => ({ ...lineInput(l), position: l.position, net: l.net.toFixed(2) })),
    discount: entity.discount.toString(), discountAmount: sums.discountAmount, subtotal: sums.subtotal, net: sums.net, groups: sums.groups, total: sums.total,
    extra: [],
    company: {
      name: own.name, address: addressLines({ ...own, name: "" }).join(", "), vatNumber: s.vatNumber, email: s.email, phone: s.phone,
      website: s.website, iban: s.iban, bankName: s.bankName,
    },
  };
}
export const offerDocument = (o: Base & { number: string; version: number; issuedOn: Date; validUntil: Date; intro: string; notes: string; paymentTerms: string }, c: CustomerWithBilling, s: FinanceSettings): DocumentContent => ({
  ...base(o, c, s), type: "Offerte", number: o.number, intro: o.intro, totalLabel: "Total CHF inkl. MWST",
  meta: [["Datum", dayOf(o.issuedOn)], ["Gültig bis", dayOf(o.validUntil)], ...(o.version > 1 ? [["Fassung", String(o.version)] as [string, string]] : [])],
  closing: [o.notes, o.paymentTerms, "Datum und Unterschrift Auftraggeber:  ______________________________"],
});
export const orderDocument = (o: Base & { number: string; orderedOn: Date; startsOn: Date | null; dueOn: Date | null; notes: string; paymentTerms: string; offer: { number: string } | null }, c: CustomerWithBilling, s: FinanceSettings): DocumentContent => ({
  ...base(o, c, s), type: "Auftragsbestätigung", number: o.number, totalLabel: "Total CHF inkl. MWST",
  intro: "Besten Dank für Ihren Auftrag. Wir bestätigen folgende Leistungen:",
  meta: [
    ["Datum", dayOf(o.orderedOn)],
    ...(o.offer ? [["Offerte", o.offer.number] as [string, string]] : []),
    ...(o.startsOn ? [["Beginn", dayOf(o.startsOn)] as [string, string]] : []),
    ...(o.dueOn ? [["Termin", dayOf(o.dueOn)] as [string, string]] : []),
  ],
  closing: [o.notes, o.paymentTerms],
});
type InvoiceLike = Pick<InvoiceFull, "title" | "discount" | "customerId" | "organizationId" | "lines" | "kind" | "number" | "issuedOn" | "dueOn" | "servicePeriod" | "intro" | "notes" | "paymentTerms" | "reference" | "order" | "credited" | "reason" | "net" | "vat" | "total" | "vatGroups">;
const stored = (i: InvoiceLike) => ({ net: i.net.toFixed(2), total: i.total.toFixed(2), groups: i.vatGroups as unknown as VatGroup[] });
const payment = (i: { number: string | null; reference: string }, amount: string, c: CustomerWithBilling, s: FinanceSettings) =>
  qrData({ iban: s.iban, creditor: companyAddress(s), debtor: customerAddress(c), amount, reference: i.reference, message: `Rechnung ${i.number}` });
export const invoiceDocument = (i: InvoiceLike, c: CustomerWithBilling, s: FinanceSettings): DocumentContent => ({
  ...base(i, c, s), ...stored(i), type: kindLabels[i.kind], number: i.number ?? "", intro: i.intro, totalLabel: "Total CHF inkl. MWST",
  meta: [
    ["Datum", dayOf(i.issuedOn)], ["Zahlbar bis", dayOf(i.dueOn)], ["Leistung", i.servicePeriod || dayOf(i.issuedOn)],
    ...(i.order ? [["Auftrag", i.order.number] as [string, string]] : []),
    ["MWST-Nr.", s.vatNumber || "–"],
  ],
  closing: [i.notes, i.paymentTerms, ...(i.number ? [] : ["Der Zahlteil mit QR-Code erscheint, sobald die Rechnung abgeschlossen ist."])],
  ...(i.number ? { qr: payment(i, i.total.toFixed(2), c, s) } : {}),
});
export const creditDocument = (i: InvoiceLike, c: CustomerWithBilling, s: FinanceSettings): DocumentContent => ({
  ...base(i, c, s), ...stored(i), type: "Gutschrift", number: i.number ?? "", totalLabel: "Gutschrift CHF inkl. MWST",
  meta: [["Datum", dayOf(i.issuedOn)], ["Zu Rechnung", i.credited?.number ?? ""], ["MWST-Nr.", s.vatNumber || "–"]],
  closing: [`Grund: ${i.reason}`, i.notes, "Der Betrag wird mit der genannten Rechnung verrechnet. Bereits bezahlte Beträge erstatten wir zurück."],
});
export async function reminderDocument(_tx: Tx, _ctx: Ctx, i: InvoiceFull, r: { level: number; issuedOn: Date; payUntil: Date; openAmount: Prisma.Decimal }, c: CustomerWithBilling, s: FinanceSettings): Promise<DocumentContent> {
  const open = r.openAmount.toFixed(2);
  const text = r.level === 1
    ? "Sicher ist es Ihrer Aufmerksamkeit entgangen: Zu der folgenden Rechnung haben wir noch keinen vollständigen Zahlungseingang erhalten. Dürfen wir Sie bitten, den offenen Betrag zu überweisen? Falls sich Ihre Zahlung mit diesem Schreiben kreuzt, betrachten Sie es bitte als gegenstandslos."
    : r.level === 2
      ? "Trotz unserer Zahlungserinnerung ist die folgende Rechnung noch offen. Wir bitten Sie, den Betrag bis zum genannten Datum zu überweisen."
      : "Die folgende Rechnung ist trotz Erinnerung und Mahnung noch offen. Wir setzen Ihnen eine letzte Frist bis zum genannten Datum. Danach behalten wir uns weitere Schritte vor.";
  return {
    ...base({ ...i, lines: [] }, c, s), type: reminderLabels[r.level], number: "", title: `Rechnung ${i.number} vom ${dayOf(i.issuedOn)}, fällig am ${dayOf(i.dueOn)}`,
    meta: [["Datum", dayOf(r.issuedOn)], ["Zahlbar bis", dayOf(r.payUntil)], ["Rechnungsbetrag", `CHF ${i.total.toFixed(2)}`], ["Offener Betrag", `CHF ${open}`]],
    intro: text, totalLabel: "", closing: ["Bei Fragen sind wir gerne für Sie da."],
    qr: payment(i, open, c, s),
  };
}

/** Fassung samt PDF ablegen. Einträge sind in der Datenbank gegen Ändern und Löschen gesperrt. */
export async function storeDocument(tx: Tx, ctx: Ctx, kind: string, entityId: string, version: number, number: string, content: DocumentContent) {
  const pdf = await renderPdf(content);
  await tx.financeDocument.create({
    data: {
      organizationId: ctx.org, kind, entityId, version, number, snapshot: JSON.parse(JSON.stringify(content)),
      sha256: createHash("sha256").update(pdf).digest("hex"), pdf: new Uint8Array(pdf), createdBy: ctx.userId,
    },
  });
}
/** PDF anzeigen: abgelegte Fassung, bei Entwürfen eine frische Vorschau mit Aufdruck. */
export async function documentPdf(userId: string, kind: string, entityId: string, version?: number) {
  const ctx = await financeContext(userId);
  const where = { organizationId: ctx.org, kind, entityId };
  const { offerOf, orderOf } = await import("./sales");
  const { invoiceOf } = await import("./invoices");
  const live = async (): Promise<DocumentContent | null> => {
    if (kind === "OFFER") {
      const o = await offerOf(db, ctx, entityId);
      return o.status === "DRAFT" ? offerDocument(o, await customerOf(db, ctx, o.customerId), await settingsOf(db, ctx)) : null;
    }
    if (kind === "ORDER") {
      const o = await orderOf(db, ctx, entityId);
      return orderDocument(o, await customerOf(db, ctx, o.customerId), await settingsOf(db, ctx));
    }
    if (kind === "INVOICE") {
      const i = await invoiceOf(db, ctx, entityId);
      if (i.status !== "DRAFT") return null;
      return (i.kind === "CREDIT" ? creditDocument : invoiceDocument)(i, await customerOf(db, ctx, i.customerId), await settingsOf(db, ctx));
    }
    if (kind === "REMINDER") return null;
    throw new PolicyError("Nicht gefunden.", 404);
  };
  const preview = version ? null : await live();
  if (preview && kind !== "ORDER")
    return { pdf: await renderPdf({ ...preview, draft: true }), name: `${preview.type} ${preview.number} Entwurf`.replace(/\s+/g, " ") };
  const document = await db.financeDocument.findFirst({ where: { ...where, ...(version ? { version } : {}) }, orderBy: { version: "desc" } });
  if (!document) {
    if (preview) return { pdf: await renderPdf({ ...preview, draft: true }), name: `${preview.type} ${preview.number} Entwurf` };
    throw new PolicyError("Dokument nicht gefunden.", 404);
  }
  const pdf = Buffer.from(document.pdf);
  if (createHash("sha256").update(pdf).digest("hex") !== document.sha256) {
    await log(db, ctx, "DOCUMENT_DAMAGED", kind, entityId, { version: document.version });
    throw new PolicyError("Das abgelegte Dokument ist beschädigt. Bitte Administration informieren.", 500);
  }
  return { pdf, name: `${(document.snapshot as { type: string }).type} ${document.number}` };
}
