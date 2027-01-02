/** Offerten und Aufträge. */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { PolicyError } from "../policy";
import { asDate, change, dto, log, nextNumber, type Ctx, type Tx } from "./context";
import { offerInput, orderInput, totals, type Line } from "./input";
import { addDays, today } from "./labels";
import { assertAddresses, assertLines, conflict, customerOf, lineInput, lineRows, ordered, settingsOf } from "./shared";
import { orderDocument, offerDocument, storeDocument } from "./documents";

const revision = z.number().int().positive();
const envelope = <T extends z.ZodType>(data: T) => z.object({ revision: revision.optional(), data }).strict();
const amounts = (t: ReturnType<typeof totals>) => ({ net: t.net, vat: t.vat, total: t.total });

export function saveOffer(userId: string, raw: unknown, id?: string) {
  const { revision: rev, data } = envelope(offerInput).parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    await customerOf(tx, ctx, data.customerId);
    const settings = await settingsOf(tx, ctx);
    const { lines, ...rest } = data;
    const sums = totals(lines, data.discount, settings.vatRates);
    const values = { ...rest, issuedOn: asDate(data.issuedOn), validUntil: asDate(data.validUntil), ...amounts(sums) };
    if (id) {
      const current = await offerOf(tx, ctx, id);
      if (current.status !== "DRAFT") throw new PolicyError("Diese Offerte ist bereits versendet. Zum Ändern «Überarbeiten» wählen.", 409);
      if (current.revision !== rev) throw conflict();
      await tx.financeLine.deleteMany({ where: { organizationId: ctx.org, offerId: id } });
      await tx.financeOffer.update({ where: { id }, data: { ...values, revision: { increment: 1 } } });
      // Automatisches Speichern erzeugt keine Protokollflut: Entwürfe zählen erst beim Versenden.
    } else {
      const created = await tx.financeOffer.create({
        data: { ...values, organizationId: ctx.org, number: await nextNumber(tx, ctx, "OFFER", data.issuedOn), createdBy: ctx.userId },
      });
      id = created.id;
      await log(tx, ctx, "OFFER_CREATED", "OFFER", id, { number: created.number });
    }
    await tx.financeLine.createMany({ data: lineRows(ctx, { offerId: id }, lines, sums) });
    return dto(await offerOf(tx, ctx, id));
  });
}
export async function offerOf(tx: Tx, ctx: Ctx, id: string) {
  const offer = await tx.financeOffer.findFirst({
    where: { id, organizationId: ctx.org },
    include: { lines: ordered, order: { select: { id: true, number: true } } },
  });
  if (!offer) throw new PolicyError("Offerte nicht gefunden.", 404);
  return offer;
}
export const offerExpired = (offer: { status: string; validUntil: Date }) =>
  offer.status === "SENT" && offer.validUntil < asDate(today());

export function offerAction(userId: string, id: string, action: string, raw: unknown) {
  const { revision: rev } = z.object({ revision }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const offer = await offerOf(tx, ctx, id);
    // Ein zweiter Klick auf «In Auftrag umwandeln» öffnet den vorhandenen Auftrag.
    if (action === "convert" && offer.order) return { orderId: offer.order.id, existing: true };
    if (offer.revision !== rev) throw conflict();
    const update = (data: Prisma.FinanceOfferUncheckedUpdateInput) =>
      tx.financeOffer.update({ where: { id }, data: { ...data, revision: { increment: 1 } } });
    const event = (name: string) => log(tx, ctx, name, "OFFER", id, { number: offer.number, version: offer.version });
    if (action === "send") {
      if (offer.status !== "DRAFT") throw new PolicyError("Diese Offerte ist bereits versendet.", 409);
      const settings = await settingsOf(tx, ctx);
      const customer = await customerOf(tx, ctx, offer.customerId);
      if (!offer.title) throw new PolicyError("Bitte eine Projektbezeichnung erfassen.");
      assertLines(offer.lines);
      assertAddresses(settings, customer, false);
      if (offer.validUntil < asDate(today())) throw new PolicyError("Die Gültigkeit ist bereits abgelaufen. Bitte neues Datum wählen.");
      await storeDocument(tx, ctx, "OFFER", id, offer.version, offer.number, offerDocument(offer, customer, settings));
      await update({ status: "SENT", sentAt: new Date() });
      await event("OFFER_SENT");
    } else if (action === "revise") {
      if (offer.status === "DRAFT") throw new PolicyError("Diese Offerte ist noch ein Entwurf.", 409);
      if (offer.order) throw new PolicyError("Zu dieser Offerte gibt es bereits einen Auftrag.", 409);
      const settings = await settingsOf(tx, ctx);
      await update({
        status: "DRAFT", version: { increment: 1 }, sentAt: null, decidedAt: null, issuedOn: asDate(today()),
        ...(offer.validUntil < asDate(today()) ? { validUntil: asDate(addDays(today(), settings.offerDays)) } : {}),
      });
      await event("OFFER_REVISED");
    } else if (action === "accept" || action === "reject") {
      if (offer.status !== "SENT") throw new PolicyError("Nur versendete Offerten können angenommen oder abgelehnt werden.", 409);
      if (action === "accept" && offerExpired(offer))
        throw new PolicyError("Die Offerte ist abgelaufen. Bitte «Überarbeiten» und mit neuer Gültigkeit versenden.", 409);
      await update({ status: action === "accept" ? "ACCEPTED" : "REJECTED", decidedAt: new Date() });
      await event(action === "accept" ? "OFFER_ACCEPTED" : "OFFER_REJECTED");
    } else if (action === "convert") {
      if (offer.status !== "ACCEPTED") throw new PolicyError("Zuerst die Offerte als angenommen markieren.", 409);
      const lines = offer.lines.map(lineInput);
      const sums = totals(lines, offer.discount.toString());
      const order = await tx.financeOrder.create({
        data: {
          organizationId: ctx.org, number: await nextNumber(tx, ctx, "ORDER", today()), customerId: offer.customerId,
          offerId: id, title: offer.title, paymentTerms: offer.paymentTerms, orderedOn: asDate(today()),
          discount: offer.discount, ...amounts(sums), createdBy: ctx.userId,
        },
      });
      await tx.financeLine.createMany({ data: lineRows(ctx, { orderId: order.id }, lines, sums) });
      await log(tx, ctx, "ORDER_CREATED", "ORDER", order.id, { number: order.number, offer: offer.number });
      await event("OFFER_CONVERTED");
      return { orderId: order.id, existing: false };
    } else if (action === "delete") {
      if (offer.status !== "DRAFT" || offer.version > 1) throw new PolicyError("Versendete Offerten bleiben erhalten.", 409);
      await event("OFFER_DELETED");
      await tx.financeOffer.delete({ where: { id } });
      return { deleted: true };
    } else throw new PolicyError("Nicht gefunden.", 404);
    return dto(await offerOf(tx, ctx, id));
  });
}

export async function orderOf(tx: Tx, ctx: Ctx, id: string) {
  const order = await tx.financeOrder.findFirst({
    where: { id, organizationId: ctx.org },
    include: {
      lines: ordered,
      offer: { select: { id: true, number: true } },
      invoices: { include: { lines: ordered }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) throw new PolicyError("Auftrag nicht gefunden.", 404);
  return order;
}
export type OrderFull = Awaited<ReturnType<typeof orderOf>>;

export function saveOrder(userId: string, raw: unknown, id?: string) {
  const { revision: rev, data } = envelope(orderInput).parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    await customerOf(tx, ctx, data.customerId);
    if (!data.title) throw new PolicyError("Bitte eine Projektbezeichnung erfassen.");
    if (data.projectKind) {
      const where = { id: data.projectId, organizationId: ctx.org };
      const found = data.projectKind === "CAMPAIGN"
        ? await tx.campaign.findFirst({ where, select: { id: true } })
        : await tx.studioSeries.findFirst({ where, select: { id: true } });
      if (!found) throw new PolicyError("Projekt nicht gefunden.", 404);
    }
    if (data.responsibleId && !(await tx.financeAccess.findFirst({ where: { userId: data.responsibleId, organizationId: ctx.org } })))
      throw new PolicyError("Verantwortliche Person nicht gefunden.", 404);
    const { lines, ...rest } = data;
    const values = {
      ...rest,
      projectId: data.projectKind ? data.projectId : "",
      orderedOn: asDate(data.orderedOn),
      startsOn: data.startsOn ? asDate(data.startsOn) : null,
      dueOn: data.dueOn ? asDate(data.dueOn) : null,
    };
    const settings = await settingsOf(tx, ctx);
    assertLines(lines);
    const sums = totals(lines, data.discount, id ? undefined : settings.vatRates);
    if (id) {
      const current = await orderOf(tx, ctx, id);
      if (current.revision !== rev) throw conflict();
      if (current.status !== "OPEN") throw new PolicyError("Dieser Auftrag ist abgeschlossen oder storniert.", 409);
      const locked = current.invoices.some((i) => i.kind !== "CREDIT" && !i.voidedAt);
      const same = JSON.stringify([current.customerId, current.discount.toString(), current.lines.map(lineInput)]) ===
        JSON.stringify([data.customerId, normal(data.discount), lines.map(normalLine)]);
      if (locked && !same)
        throw new PolicyError("Positionen, Rabatt und Kunde sind gesperrt, weil bereits Rechnungen bestehen.", 409);
      await tx.financeOrder.update({ where: { id }, data: { ...values, ...amounts(sums), revision: { increment: 1 } } });
      // Unveränderte Positionen behalten ihre Kennung, damit Teilrechnungen zugeordnet bleiben.
      if (!same) {
        await tx.financeLine.deleteMany({ where: { organizationId: ctx.org, orderId: id } });
        await tx.financeLine.createMany({ data: lineRows(ctx, { orderId: id }, lines, sums) });
      }
      await log(tx, ctx, "ORDER_UPDATED", "ORDER", id, { number: current.number, linesChanged: !same });
    } else {
      const order = await tx.financeOrder.create({
        data: { ...values, ...amounts(sums), organizationId: ctx.org, number: await nextNumber(tx, ctx, "ORDER", data.orderedOn), createdBy: ctx.userId },
      });
      id = order.id;
      await tx.financeLine.createMany({ data: lineRows(ctx, { orderId: id }, lines, sums) });
      await log(tx, ctx, "ORDER_CREATED", "ORDER", id, { number: order.number });
    }
    return { id };
  });
}
const normal = (v: string) => String(v.includes(".") ? v.replace(/\.?0+$/, "") : v);
const normalLine = (l: Line): Line => ({
  itemNumber: l.itemNumber, name: l.name, description: l.description, unit: l.unit,
  quantity: normal(l.quantity), price: normal(l.price), discount: normal(l.discount), vatRate: normal(l.vatRate),
});

export function orderAction(userId: string, id: string, action: string, raw: unknown) {
  const { revision: rev } = z.object({ revision }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const order = await orderOf(tx, ctx, id);
    if (order.revision !== rev) throw conflict();
    if (action === "confirm") {
      const settings = await settingsOf(tx, ctx);
      const customer = await customerOf(tx, ctx, order.customerId);
      assertLines(order.lines);
      assertAddresses(settings, customer, false);
      const last = await tx.financeDocument.aggregate({ where: { organizationId: ctx.org, kind: "ORDER", entityId: id }, _max: { version: true } });
      const version = (last._max.version ?? 0) + 1;
      await storeDocument(tx, ctx, "ORDER", id, version, order.number, orderDocument(order, customer, settings));
      await log(tx, ctx, "ORDER_CONFIRMED", "ORDER", id, { number: order.number, version });
      return { version };
    }
    const status = ({ done: "DONE", reopen: "OPEN", cancel: "CANCELLED" } as const)[action];
    if (!status) throw new PolicyError("Nicht gefunden.", 404);
    if (action === "cancel" && order.invoices.some((i) => i.kind !== "CREDIT" && !i.voidedAt))
      throw new PolicyError("Zu diesem Auftrag bestehen Rechnungen. Zuerst Entwürfe löschen oder Rechnungen stornieren.", 409);
    await tx.financeOrder.update({ where: { id }, data: { status, revision: { increment: 1 } } });
    await log(tx, ctx, `ORDER_${status}`, "ORDER", id, { number: order.number });
    return { id };
  });
}
