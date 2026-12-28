import { z } from "zod";
import { PolicyError } from "../policy";
import { calculate, cents, units, type LineInput } from "./money";

const text = (max: number) => z.string().trim().max(max);
export const id = z.string().min(1).max(100);
export const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte ein gültiges Datum wählen.")
  .refine((v) => {
    const date = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v && v >= "2000-01-01" && v < "2100-01-01";
  }, "Bitte ein gültiges Datum wählen.");
const number = (decimals: number, check: (v: bigint) => boolean, message: string) =>
  z.string().trim().max(20).refine((v) => {
    try {
      return check(units(v, decimals));
    } catch {
      return false;
    }
  }, message);
export const amount = number(2, (v) => v > 0n && v < 100000000000n, "Betrag prüfen: grösser als 0, höchstens zwei Nachkommastellen.");
export const price = number(2, (v) => v >= 0n && v < 1000000000n, "Einzelpreis prüfen: höchstens zwei Nachkommastellen.");
const percent = number(2, (v) => v >= 0n && v <= 10000n, "Rabatt zwischen 0 und 100 %.");
export const line = z
  .object({
    itemNumber: text(40).default(""),
    name: text(250),
    description: text(4000).default(""),
    quantity: number(3, (v) => v > 0n && v < 1000000000n, "Menge prüfen: grösser als 0, höchstens drei Nachkommastellen."),
    unit: text(30).default(""),
    price,
    discount: percent.default("0"),
    vatRate: percent,
  })
  .strict();
export const lines = z.array(line).max(200);
export type Line = z.infer<typeof line>;
export const offerInput = z
  .object({
    customerId: id, title: text(250), intro: text(4000), notes: text(4000), paymentTerms: text(1000),
    issuedOn: day, validUntil: day, discount: percent, lines,
  })
  .strict()
  .refine((v) => v.validUntil >= v.issuedOn, "Die Gültigkeit darf nicht vor dem Offertdatum enden.");
export const orderInput = z
  .object({
    customerId: id, title: text(250), notes: text(4000), paymentTerms: text(1000), orderedOn: day,
    startsOn: day.nullable(), dueOn: day.nullable(), responsibleId: id.nullable(),
    projectKind: z.enum(["", "CAMPAIGN", "SERIES"]), projectId: z.string().max(100), discount: percent, lines,
  })
  .strict()
  .refine((v) => !v.startsOn || !v.dueOn || v.dueOn >= v.startsOn, "Der Termin darf nicht vor dem Beginn liegen.");
export const invoiceInput = z
  .object({
    customerId: id, title: text(250), intro: text(4000), notes: text(4000), paymentTerms: text(1000),
    servicePeriod: text(120), issuedOn: day, dueOn: day, discount: percent, lines,
  })
  .strict()
  .refine((v) => v.dueOn >= v.issuedOn, "Die Zahlungsfrist darf nicht vor dem Rechnungsdatum enden.");
export const recurringInput = z
  .object({
    customerId: id, title: text(250).min(1), notes: text(4000),
    months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
    startsOn: day, endsOn: day.nullable(), active: z.boolean(), discount: percent, lines: lines.min(1),
  })
  .strict()
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, "Das Ende darf nicht vor dem Beginn liegen.");
export const itemInput = z
  .object({
    number: text(40).min(1), name: text(250).min(1), description: text(4000), unit: text(30).min(1),
    price, vatRate: percent, category: text(60).min(1),
  })
  .strict();
const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Land als Kürzel, z. B. CH.");
const mail = z.union([z.literal(""), z.email().max(254)]);
export const customerInput = z
  .object({
    customerNumber: text(40), billingName: text(70), addition: text(70), street: text(70), houseNumber: text(16),
    zip: text(16), city: text(35), country, deliveryDiffers: z.boolean(), deliveryName: text(70), deliveryStreet: text(70),
    deliveryHouse: text(16), deliveryZip: text(16), deliveryCity: text(35), deliveryCountry: country, invoiceEmail: mail,
    vatNumber: text(40), paymentDays: z.number().int().min(0).max(365).nullable(),
  })
  .strict();
export const settingsInput = z
  .object({
    companyName: text(70), street: text(70), houseNumber: text(16), zip: text(16), city: text(35), country,
    vatNumber: text(40), iban: text(40), bankName: text(100), email: mail, phone: text(40), website: text(200),
    paymentDays: z.number().int().min(0).max(365), offerDays: z.number().int().min(1).max(365),
    vatRates: z.array(percent).min(1).max(10), paymentTerms: text(1000), offerNote: text(2000), invoiceNote: text(2000),
  })
  .strict();

/** Summen immer neu aus den Positionen rechnen, nie aus dem Browser übernehmen. */
export function totals(input: LineInput[], discount: string, vatRates?: string[]) {
  if (vatRates) {
    const known = vatRates.map((r) => units(r, 2));
    if (input.some((l) => !known.includes(units(l.vatRate, 2))))
      throw new PolicyError("Dieser MWST-Satz ist in den Stammdaten nicht hinterlegt.");
  }
  const result = calculate(input, discount);
  if (cents(result.total) > 99999999999n) throw new PolicyError("Der Gesamtbetrag ist zu hoch.");
  return result;
}
