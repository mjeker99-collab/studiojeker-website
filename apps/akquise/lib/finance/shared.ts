import type { FinanceSettings, Prisma } from "@prisma/client";
import { PolicyError } from "../policy";
import type { Ctx, Tx } from "./context";
import type { Address } from "./qr";
import { cleanIban, ibanValid } from "./qr";
import type { Line } from "./input";
import type { Totals } from "./money";

export const conflict = () =>
  new PolicyError("Der Eintrag wurde inzwischen geändert. Bitte neu laden.", 409);
export async function settingsOf(tx: Tx, ctx: Ctx): Promise<FinanceSettings> {
  return (
    (await tx.financeSettings.findUnique({ where: { organizationId: ctx.org } })) ??
    (await tx.financeSettings.create({ data: { organizationId: ctx.org } }))
  );
}
export async function customerOf(tx: Tx, ctx: Ctx, id: string) {
  const customer = await tx.customer.findFirst({
    where: { id, organizationId: ctx.org },
    include: { billing: true },
  });
  if (!customer) throw new PolicyError("Kunde nicht gefunden.", 404);
  return customer;
}
export type CustomerWithBilling = Awaited<ReturnType<typeof customerOf>>;
export const customerAddress = (c: CustomerWithBilling): Address => ({
  name: c.billing?.billingName || c.name,
  street: c.billing?.street || "",
  houseNumber: c.billing?.houseNumber || "",
  zip: c.billing?.zip || "",
  city: c.billing?.city || "",
  country: c.billing?.country || "CH",
});
export const companyAddress = (s: FinanceSettings): Address => ({
  name: s.companyName, street: s.street, houseNumber: s.houseNumber, zip: s.zip, city: s.city, country: s.country,
});
export function assertAddresses(settings: FinanceSettings, customer: CustomerWithBilling, bank: boolean) {
  const missing: string[] = [];
  if (!settings.companyName || !settings.street || !settings.zip || !settings.city) missing.push("eigene Firmenadresse");
  if (bank && !settings.vatNumber) missing.push("eigene MWST-Nummer");
  if (bank && !ibanValid(cleanIban(settings.iban))) missing.push("gültige IBAN");
  const a = customerAddress(customer);
  if (!a.street || !a.zip || !a.city) missing.push(`Rechnungsadresse von ${customer.name}`);
  if (missing.length) throw new PolicyError(`Bitte zuerst in den Stammdaten ergänzen: ${missing.join(", ")}.`);
}
export function assertLines(lines: { name: string }[]) {
  if (!lines.length) throw new PolicyError("Bitte mindestens eine Position erfassen.");
  if (lines.some((l) => !l.name.trim())) throw new PolicyError("Jede Position braucht eine Bezeichnung.");
}
export const lineRows = (ctx: Ctx, parent: Partial<Prisma.FinanceLineCreateManyInput>, lines: Line[], totals: Totals) =>
  lines.map((l, i) => ({ ...l, ...parent, organizationId: ctx.org, position: i + 1, net: totals.lines[i] }));
/** Vorhandene Positionen als Eingabe weiterverwenden (Umwandlung, Abo, Kopie). */
export const lineInput = (l: {
  itemNumber: string; name: string; description: string; unit: string;
  quantity: Prisma.Decimal; price: Prisma.Decimal; discount: Prisma.Decimal; vatRate: Prisma.Decimal;
}): Line => ({
  itemNumber: l.itemNumber, name: l.name, description: l.description, unit: l.unit,
  quantity: l.quantity.toString(), price: l.price.toString(), discount: l.discount.toString(), vatRate: l.vatRate.toString(),
});
export const ordered = { orderBy: { position: "asc" as const } };
