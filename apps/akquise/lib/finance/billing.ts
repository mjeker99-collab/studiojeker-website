/**
 * Abrechnungsstand eines Auftrags. Entwürfe zählen mit (reserviert), stornierte
 * Rechnungen nicht. Gutschriften über einen Teilbetrag sind Preisnachlässe und
 * geben keine Leistung zur erneuten Verrechnung frei.
 */
import { calculate, cents, decimal, rateKey, units, type LineInput, type VatGroup } from "./money";

export type OrderLine = LineInput & { id: string; name: string };
export type BilledInvoice = {
  kind: string;
  voidedAt: unknown;
  vatGroups: VatGroup[];
  lines: { orderLineId: string | null; quantity: string }[];
};
export function billingState(order: { discount: string; lines: OrderLine[] }, invoices: BilledInvoice[]) {
  const totals = calculate(order.lines, order.discount);
  const counted = invoices.filter((i) => i.kind !== "CREDIT" && !i.voidedAt);
  const remaining = new Map(totals.groups.map((g) => [g.rate, cents(g.net)]));
  const deposits = new Map<string, bigint>();
  const quantity = new Map(order.lines.map((l) => [l.id, units(l.quantity, 3)]));
  for (const invoice of counted) {
    for (const group of invoice.vatGroups) {
      const rate = rateKey(group.rate);
      remaining.set(rate, (remaining.get(rate) ?? 0n) - cents(group.net));
      if (invoice.kind === "DEPOSIT") deposits.set(rate, (deposits.get(rate) ?? 0n) + cents(group.net));
    }
    for (const line of invoice.lines)
      if (line.orderLineId) quantity.set(line.orderLineId, (quantity.get(line.orderLineId) ?? 0n) - units(line.quantity, 3));
  }
  const left = [...remaining.values()].reduce((a, b) => a + b, 0n);
  return {
    net: totals.net,
    billed: decimal(cents(totals.net) - left),
    remaining: decimal(left),
    byRate: [...remaining].map(([rate, value]) => ({ rate, net: value })),
    deposits: [...deposits].map(([rate, value]) => ({ rate, net: value })),
    quantities: Object.fromEntries([...quantity].map(([id, q]) => [id, decimal(q, 3)])),
    count: counted.length,
    closed: counted.some((i) => i.kind === "CLOSING" || i.kind === "SINGLE"),
  };
}
