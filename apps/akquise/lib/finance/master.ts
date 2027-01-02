/** Stammdaten: Firma, Katalog, Rechnungsadressen, Zugriffe, Kundenimport und Protokoll. */
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { db } from "../db";
import { PolicyError } from "../policy";
import { change, dto, financeContext, log, requireRole } from "./context";
import { customerInput, id as idInput, itemInput, settingsInput } from "./input";
import { today } from "./labels";
import { plain, units } from "./money";
import { cleanIban, ibanValid } from "./qr";
import { conflict, customerOf, settingsOf } from "./shared";

const revision = z.number().int().positive();
export function saveSettings(userId: string, raw: unknown) {
  const { revision: rev, data } = z.object({ revision, data: settingsInput }).strict().parse(raw);
  if (data.iban && !ibanValid(data.iban)) throw new PolicyError("Diese IBAN ist ungültig. Es braucht ein Konto aus der Schweiz oder Liechtenstein.");
  if (data.vatNumber && !/^CHE-?\d{3}\.?\d{3}\.?\d{3}( (MWST|TVA|IVA))?$/.test(data.vatNumber))
    throw new PolicyError("MWST-Nummer im Format CHE-123.456.789 MWST angeben.");
  return change(userId, "MANAGER", async (tx, ctx) => {
    const current = await settingsOf(tx, ctx);
    if (current.revision !== rev) throw conflict();
    const saved = await tx.financeSettings.update({
      where: { organizationId: ctx.org },
      data: { ...data, iban: cleanIban(data.iban), vatRates: [...new Set(data.vatRates.map(plain))], revision: { increment: 1 } },
    });
    const changed = Object.keys(data).filter((k) => JSON.stringify(current[k as keyof typeof current]) !== JSON.stringify(saved[k as keyof typeof saved]));
    // Nur die Feldnamen: Kontodaten gehören nicht ins Protokoll.
    await log(tx, ctx, "SETTINGS_UPDATED", "SETTINGS", ctx.org, { changed });
    return dto(saved);
  });
}
export function saveItem(userId: string, raw: unknown, id?: string) {
  const { revision: rev, data } = z.object({ revision: revision.optional(), data: itemInput }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const settings = await settingsOf(tx, ctx);
    if (!settings.vatRates.some((r) => units(r, 2) === units(data.vatRate, 2))) throw new PolicyError("Dieser MWST-Satz ist nicht hinterlegt.");
    const twin = await tx.financeItem.findFirst({ where: { organizationId: ctx.org, number: data.number, NOT: id ? { id } : undefined } });
    if (twin) throw new PolicyError(`Die Artikelnummer ${data.number} ist bereits vergeben.`, 409);
    if (id) {
      const updated = await tx.financeItem.updateMany({ where: { id, organizationId: ctx.org, revision: rev }, data: { ...data, revision: { increment: 1 } } });
      if (!updated.count) throw conflict();
    } else id = (await tx.financeItem.create({ data: { ...data, organizationId: ctx.org } })).id;
    await log(tx, ctx, "ITEM_SAVED", "ITEM", id, { number: data.number, price: data.price });
    return { id };
  });
}
export function archiveItem(userId: string, id: string, raw: unknown) {
  const data = z.object({ revision, archived: z.boolean() }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const updated = await tx.financeItem.updateMany({
      where: { id, organizationId: ctx.org, revision: data.revision },
      data: { archivedAt: data.archived ? new Date() : null, revision: { increment: 1 } },
    });
    if (!updated.count) throw conflict();
    await log(tx, ctx, data.archived ? "ITEM_ARCHIVED" : "ITEM_RESTORED", "ITEM", id);
    return { id };
  });
}
export function saveBilling(userId: string, customerId: string, raw: unknown) {
  const { revision: rev, data } = z.object({ revision: z.number().int().min(0), data: customerInput }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const customer = await customerOf(tx, ctx, customerId);
    if ((customer.billing?.revision ?? 0) !== rev) throw conflict();
    if (data.customerNumber && (await tx.financeCustomer.findFirst({ where: { organizationId: ctx.org, customerNumber: data.customerNumber, NOT: { customerId } } })))
      throw new PolicyError(`Die Kundennummer ${data.customerNumber} ist bereits vergeben.`, 409);
    const saved = await tx.financeCustomer.upsert({
      where: { customerId },
      create: { ...data, customerId, organizationId: ctx.org },
      update: { ...data, revision: { increment: 1 } },
    });
    await log(tx, ctx, "CUSTOMER_BILLING_SAVED", "CUSTOMER", customerId);
    return dto(saved);
  });
}
/** Neuer Kunde in der bestehenden StudioONE-Kundenliste. */
export function createCustomer(userId: string, raw: unknown) {
  const { name } = z.object({ name: z.string().trim().min(1).max(250) }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    if ((await tx.customer.findMany({ where: { organizationId: ctx.org }, select: { name: true } })).some((c) => key(c.name) === key(name)))
      throw new PolicyError("Dieser Kunde ist bereits erfasst.", 409);
    const customer = await tx.customer.create({ data: { name, organizationId: ctx.org } });
    await log(tx, ctx, "CUSTOMER_CREATED", "CUSTOMER", customer.id);
    return { id: customer.id };
  });
}
const key = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("de-CH");

export async function accessList(userId: string) {
  const ctx = await financeContext(userId);
  requireRole(ctx, "MANAGER");
  const users = await db.user.findMany({
    where: { active: true, OR: [{ financeAccess: null }, { financeAccess: { organizationId: ctx.org } }] },
    select: { id: true, name: true, email: true, financeAccess: { select: { role: true } } }, orderBy: { name: "asc" },
  });
  return users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.financeAccess?.role ?? "" }));
}
export function setAccess(userId: string, raw: unknown) {
  const data = z.object({ userId: idInput, role: z.enum(["", "VIEWER", "EDITOR", "MANAGER"]) }).strict().parse(raw);
  return change(userId, "MANAGER", async (tx, ctx) => {
    const target = await tx.user.findFirst({ where: { id: data.userId, active: true }, include: { financeAccess: true } });
    if (!target || (target.financeAccess && target.financeAccess.organizationId !== ctx.org)) throw new PolicyError("Person nicht gefunden.", 404);
    const managers = await tx.financeAccess.count({ where: { organizationId: ctx.org, role: "MANAGER", user: { active: true }, NOT: { userId: target.id } } });
    if (data.role !== "MANAGER" && !managers) throw new PolicyError("Mindestens eine Person braucht Finanzverantwortung.", 409);
    if (!data.role) await tx.financeAccess.deleteMany({ where: { userId: target.id, organizationId: ctx.org } });
    else await tx.financeAccess.upsert({ where: { userId: target.id }, create: { userId: target.id, organizationId: ctx.org, role: data.role }, update: { role: data.role } });
    await log(tx, ctx, "ACCESS_CHANGED", "ACCESS", target.id, { from: target.financeAccess?.role ?? "", to: data.role });
    return { ok: true };
  });
}
export async function auditList(userId: string, entityId?: string) {
  const ctx = await financeContext(userId);
  requireRole(ctx, "MANAGER");
  return dto(await db.financeAudit.findMany({ where: { organizationId: ctx.org, ...(entityId ? { entityId } : {}) }, orderBy: { createdAt: "desc" }, take: 200 }));
}

/** Spaltennamen aus Bexio-, Excel- und eigenen Listen. */
const columns: Record<string, string[]> = {
  name: ["name", "firma", "firmenname", "kunde", "name 1", "name1", "company"],
  customerNumber: ["kundennummer", "kundennr", "kunden-nr.", "kontaktnummer", "nr.", "nr", "nummer"],
  street: ["strasse", "straße", "adresse", "street"],
  houseNumber: ["hausnummer", "hausnr", "nr. (haus)", "house_number"],
  zip: ["plz", "postleitzahl", "zip", "postcode"],
  city: ["ort", "stadt", "city"],
  country: ["land", "country", "ländercode"],
  email: ["e-mail", "email", "mail", "e-mail-adresse"],
  vatNumber: ["mwst-nummer", "mwst-nr.", "mwst-nr", "uid", "ust-id"],
};
type ImportRow = { row: number; name: string; status: "NEW" | "UPDATE" | "SKIP"; note: string; data: Record<string, string> };
/** Zuerst Vorschau, dann ausdrücklich übernehmen. Bestehende Angaben werden nie überschrieben. */
export async function importCustomers(userId: string, raw: unknown) {
  const input = z.object({ text: z.string().min(1).max(2_000_000), confirm: z.boolean() }).strict().parse(raw);
  let records: string[][];
  try {
    const firstLine = input.text.split(/\r?\n/, 1)[0];
    const delimiter = [";", ",", "\t"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
    records = parse(input.text, { delimiter, bom: true, skip_empty_lines: true, trim: true, relax_column_count: true, max_record_size: 20000 });
  } catch {
    throw new PolicyError("Die Datei ist keine lesbare CSV-Liste.");
  }
  const header = (records.shift() ?? []).map((h) => h.toLowerCase());
  const at = Object.fromEntries(Object.entries(columns).map(([field, names]) => [field, header.findIndex((h) => names.includes(h))]));
  if (at.name < 0) throw new PolicyError("Spalte «Firma» oder «Name» fehlt in der ersten Zeile.");
  if (records.length > 5000) throw new PolicyError("Höchstens 5000 Zeilen auf einmal.");
  return change(userId, "MANAGER", async (tx, ctx) => {
    const customers = await tx.customer.findMany({ where: { organizationId: ctx.org }, include: { billing: true } });
    const byName = new Map(customers.map((c) => [key(c.name), c]));
    const numbers = new Map(customers.filter((c) => c.billing?.customerNumber).map((c) => [c.billing!.customerNumber, c.id]));
    const seen = new Set<string>();
    const limits: Record<string, number> = { name: 250, customerNumber: 40, street: 70, houseNumber: 16, zip: 16, city: 35, country: 2, email: 254, vatNumber: 40 };
    const rows: ImportRow[] = [];
    for (const [index, record] of records.entries()) {
      const data = Object.fromEntries(Object.entries(at).map(([field, i]) => [field, i < 0 ? "" : (record[i] ?? "").trim()]));
      // «Hauptstrasse 12a» in einer Spalte: Hausnummer abtrennen, wie es die QR-Rechnung verlangt.
      const split = !data.houseNumber && data.street.match(/^(.*\D)\s+(\d+\s?[a-zA-Z]?)$/);
      if (split) { data.street = split[1].trim(); data.houseNumber = split[2]; }
      data.country = ({ "": "CH", schweiz: "CH", switzerland: "CH", deutschland: "DE", österreich: "AT", liechtenstein: "LI" } as Record<string, string>)[data.country.toLowerCase()] ?? data.country.toUpperCase();
      const existing = byName.get(key(data.name));
      const row: ImportRow = { row: index + 2, name: data.name, status: "NEW", note: "", data };
      const long = Object.keys(limits).find((f) => data[f].length > limits[f]);
      const owner = data.customerNumber ? numbers.get(data.customerNumber) : undefined;
      if (!data.name) Object.assign(row, { status: "SKIP", note: "Name fehlt" });
      else if (seen.has(key(data.name))) Object.assign(row, { status: "SKIP", note: "Doppelt in der Datei" });
      else if (long) Object.assign(row, { status: "SKIP", note: `Zu langer Eintrag: ${long}` });
      else if (!/^[A-Z]{2}$/.test(data.country)) Object.assign(row, { status: "SKIP", note: "Land als Kürzel angeben, z. B. CH" });
      else if (data.email && !z.email().safeParse(data.email).success) Object.assign(row, { status: "SKIP", note: "E-Mail ungültig" });
      else if (owner && owner !== existing?.id) Object.assign(row, { status: "SKIP", note: "Kundennummer gehört zu einem anderen Kunden" });
      else if (existing?.billing) Object.assign(row, { status: "SKIP", note: "Bereits mit Rechnungsadresse vorhanden" });
      else if (existing) Object.assign(row, { status: "UPDATE", note: "Rechnungsadresse wird ergänzt" });
      seen.add(key(data.name));
      if (row.status !== "SKIP" && data.customerNumber) numbers.set(data.customerNumber, existing?.id ?? `row-${index}`);
      rows.push(row);
    }
    if (input.confirm) {
      for (const { status, data } of rows) {
        if (status === "SKIP") continue;
        const customerId = byName.get(key(data.name))?.id ??
          (await tx.customer.create({ data: { organizationId: ctx.org, name: data.name, contactEmail: data.email } })).id;
        const { customerNumber, street, houseNumber, zip, city, country, vatNumber } = data;
        await tx.financeCustomer.create({ data: { customerId, organizationId: ctx.org, customerNumber, street, houseNumber, zip, city, country, vatNumber, invoiceEmail: data.email } });
      }
      await log(tx, ctx, "CUSTOMERS_IMPORTED", "CUSTOMER", today(), { rows: rows.length, imported: rows.filter((r) => r.status !== "SKIP").length });
    }
    const count = (s: ImportRow["status"]) => rows.filter((r) => r.status === s).length;
    return { confirmed: input.confirm, created: count("NEW"), updated: count("UPDATE"), skipped: count("SKIP"), rows: rows.slice(0, 200).map(({ row, name, status, note }) => ({ row, name, status, note })) };
  });
}
