/** Rechnungen, Gutschriften, Zahlungen, Mahnungen und Abonnemente. */
import { z } from "zod";
import type { FinanceInvoiceKind, Prisma } from "@prisma/client";
import { PolicyError } from "../policy";
import { billingState } from "./billing";
import { asDate, change, dto, log, nextNumber, type Ctx, type Tx } from "./context";
import { creditDocument, invoiceDocument, reminderDocument, storeDocument } from "./documents";
import { amount, day, id as idInput, invoiceInput, recurringInput, totals, type Line } from "./input";
import { addDays, addMonths, daysBetween, swissDate, today } from "./labels";
import { add, allocate, cents, compare, decimal, divide, plain, rateKey, subtract, units, vatOf, type VatGroup } from "./money";
import { paymentReference, qrData, qrPayload, validateQrPayload } from "./qr";
import { orderOf, type OrderFull } from "./sales";
import { assertAddresses, assertLines, companyAddress, conflict, customerAddress, customerOf, lineInput, lineRows, ordered, settingsOf } from "./shared";

const revision = z.number().int().positive();
const include = {
  lines: ordered,
  payments: { orderBy: { paidOn: "asc" as const } },
  reminders: { orderBy: { level: "asc" as const } },
  credits: { select: { id: true, number: true, status: true, net: true, vat: true, total: true, vatGroups: true } },
  order: { select: { id: true, number: true } },
  credited: { select: { id: true, number: true, issuedOn: true } },
};
export async function invoiceOf(tx: Tx, ctx: Ctx, id: string) {
  const invoice = await tx.financeInvoice.findFirst({ where: { id, organizationId: ctx.org }, include });
  if (!invoice) throw new PolicyError("Rechnung nicht gefunden.", 404);
  return invoice;
}
export type InvoiceFull = Awaited<ReturnType<typeof invoiceOf>>;
export const groupsOf = (value: Prisma.JsonValue) => value as unknown as VatGroup[];

/** Bezahlt, gutgeschrieben und offen. Einzige Berechnung für Liste, Dashboard, Mahnung und Export. */
export function invoiceBalance(invoice: {
  kind: string; status: string; total: Prisma.Decimal; dueOn: Date; voidedAt: Date | null;
  payments: { amount: Prisma.Decimal; voidedAt: Date | null }[];
  credits: { status: string; total: Prisma.Decimal }[];
}, now = today()) {
  const paid = add("0", ...invoice.payments.filter((p) => !p.voidedAt).map((p) => p.amount.toFixed(2)));
  const credited = add("0", ...invoice.credits.filter((c) => c.status === "FINAL").map((c) => c.total.toFixed(2)));
  const active = invoice.status === "FINAL" && invoice.kind !== "CREDIT";
  const open = active ? subtract(invoice.total.toFixed(2), paid, credited) : "0.00";
  const due = invoice.dueOn.toISOString().slice(0, 10);
  const state =
    invoice.status === "DRAFT" ? "DRAFT"
    : invoice.kind === "CREDIT" ? "CREDIT"
    : invoice.voidedAt ? "VOID"
    : compare(open, "0") <= 0 ? "PAID"
    : due < now ? "OVERDUE"
    : compare(paid, "0") > 0 ? "PARTIAL"
    : "OPEN";
  return { paid, credited, open, state, overdueDays: state === "OVERDUE" ? daysBetween(due, now) : 0 } as const;
}
const sumsOf = (t: ReturnType<typeof totals>) => ({
  net: t.net, vat: t.vat, total: t.total, vatGroups: t.groups as unknown as Prisma.InputJsonValue,
});

export function saveInvoice(userId: string, raw: unknown, id?: string) {
  const { revision: rev, data } = z.object({ revision: revision.optional(), data: invoiceInput }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    await customerOf(tx, ctx, data.customerId);
    const settings = await settingsOf(tx, ctx);
    const { lines, customerId, discount, ...rest } = data;
    const meta = { ...rest, issuedOn: asDate(data.issuedOn), dueOn: asDate(data.dueOn) };
    if (id) {
      const current = await invoiceOf(tx, ctx, id);
      if (current.status !== "DRAFT") throw new PolicyError("Abgeschlossene Rechnungen sind gesperrt. Korrekturen laufen über eine Gutschrift.", 409);
      if (current.revision !== rev) throw conflict();
      if (current.kind === "CREDIT" || current.orderId) {
        // Beträge stammen aus Auftrag oder Originalrechnung und bleiben fest.
        await tx.financeInvoice.update({ where: { id }, data: { ...meta, revision: { increment: 1 } } });
        return dto(await invoiceOf(tx, ctx, id));
      }
    }
    const sums = totals(lines, discount, settings.vatRates);
    if (id) {
      await tx.financeLine.deleteMany({ where: { organizationId: ctx.org, invoiceId: id } });
      await tx.financeInvoice.update({ where: { id }, data: { ...meta, customerId, discount, ...sumsOf(sums), revision: { increment: 1 } } });
    } else {
      const created = await tx.financeInvoice.create({
        data: { ...meta, customerId, discount, ...sumsOf(sums), organizationId: ctx.org, createdBy: ctx.userId },
      });
      id = created.id;
      await log(tx, ctx, "INVOICE_CREATED", "INVOICE", id);
    }
    await tx.financeLine.createMany({ data: lineRows(ctx, { invoiceId: id }, lines, sums) });
    return dto(await invoiceOf(tx, ctx, id));
  });
}

export const orderBilling = (order: OrderFull) =>
  billingState(
    { discount: order.discount.toString(), lines: order.lines.map((l) => ({ ...lineInput(l), id: l.id })) },
    order.invoices.map((i) => ({
      kind: i.kind, voidedAt: i.voidedAt, vatGroups: groupsOf(i.vatGroups),
      lines: i.lines.map((l) => ({ orderLineId: l.orderLineId, quantity: l.quantity.toString() })),
    })),
  );

const billInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("DEPOSIT"), revision, percent: z.string().max(10).optional(), amount: amount.optional() }).strict(),
  z.object({ mode: z.literal("PARTIAL"), revision, quantities: z.record(z.string().max(100), z.string().max(20)) }).strict(),
  z.object({ mode: z.literal("REST"), revision }).strict(),
]);
/** Rechnungsentwurf aus einem Auftrag. Nie mehr als der verbleibende Auftragswert. */
export function billOrder(userId: string, orderId: string, raw: unknown) {
  const data = billInput.parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    const order = await orderOf(tx, ctx, orderId);
    if (order.revision !== data.revision) throw conflict();
    if (order.status === "CANCELLED") throw new PolicyError("Dieser Auftrag ist storniert.", 409);
    const state = orderBilling(order);
    if (cents(state.remaining) <= 0n) throw new PolicyError("Dieser Auftrag ist bereits vollständig verrechnet.", 409);
    type Row = Line & { orderLineId?: string; kind?: "ITEM" | "ADJUSTMENT" };
    let rows: Row[] = [];
    let kind: FinanceInvoiceKind;
    let discount = "0";
    const position = (name: string, rate: string, net: bigint, adjustment = false): Row => ({
      itemNumber: "", name, description: "", unit: "Pauschal", quantity: "1", price: decimal(net), discount: "0",
      vatRate: rate, ...(adjustment ? { kind: "ADJUSTMENT" as const } : {}),
    });
    if (data.mode === "DEPOSIT") {
      kind = "DEPOSIT";
      let net: bigint;
      if (data.amount) net = cents(data.amount);
      else {
        let percent = 0n;
        try { percent = units(data.percent ?? "", 2); } catch { /* unten gemeldet */ }
        if (percent <= 0n || percent > 10000n) throw new PolicyError("Bitte einen Betrag oder Prozentsatz zwischen 0 und 100 angeben.");
        net = divide(cents(state.net) * percent, 10000n);
      }
      if (net <= 0n || net > cents(state.remaining))
        throw new PolicyError(`Der Betrag übersteigt den verbleibenden Auftragswert von CHF ${state.remaining} exkl. MWST.`, 409);
      const share = data.percent && !data.amount ? ` (${plain(data.percent)} %)` : "";
      const rates = state.byRate.filter((r) => r.net > 0n);
      const parts = allocate(net, rates.map((r) => r.net));
      rows = rates.map((r, i) => ({ rate: r.rate, net: parts[i] })).filter((p) => p.net > 0n)
        .map((p) => position(`Akontozahlung${share} gemäss Auftrag ${order.number}`, p.rate, p.net));
    } else {
      discount = order.discount.toString();
      const chosen = (id: string) => {
        if (data.mode === "REST") return units(state.quantities[id], 3);
        try { return units(data.quantities[id] || "0", 3); } catch { throw new PolicyError("Bitte die Mengen prüfen."); }
      };
      if (data.mode === "PARTIAL" && Object.keys(data.quantities).some((key) => !order.lines.some((l) => l.id === key)))
        throw new PolicyError("Position gehört nicht zu diesem Auftrag.", 404);
      for (const line of order.lines) {
        const wanted = chosen(line.id);
        if (wanted < 0n || wanted > units(state.quantities[line.id], 3))
          throw new PolicyError(`«${line.name}»: Es sind nur noch ${plain(state.quantities[line.id])} ${line.unit} offen.`, 409);
        if (wanted > 0n) rows.push({ ...lineInput(line), quantity: plain(decimal(wanted, 3)), orderLineId: line.id });
      }
      if (data.mode === "PARTIAL") {
        kind = "PARTIAL";
        if (!rows.length) throw new PolicyError("Bitte mindestens eine Menge angeben.");
        const groups = totals(rows, discount).groups;
        if (groups.some((g) => cents(g.net) > (state.byRate.find((r) => r.rate === g.rate)?.net ?? 0n)))
          throw new PolicyError("Zusammen mit den bisherigen Rechnungen wäre das mehr als der Auftragswert. Bitte die Schlussrechnung wählen: Sie zieht Akontobeträge ab.", 409);
      } else {
        kind = state.count ? "CLOSING" : "SINGLE";
        for (const deposit of state.deposits)
          if (deposit.net > 0n) rows.push(position("Abzüglich bereits verrechneter Akontozahlungen", deposit.rate, -deposit.net, true));
        // Rundungen früherer Teilrechnungen ausgleichen: Der Rest geht genau auf.
        const groups = totals(rows, discount).groups;
        for (const { rate, net } of state.byRate) {
          const difference = net - cents(groups.find((g) => g.rate === rate)?.net ?? "0");
          if (difference !== 0n) rows.push(position("Rundungsausgleich", rate, difference, true));
        }
      }
    }
    const sums = totals(rows, discount);
    const customer = await customerOf(tx, ctx, order.customerId);
    const settings = await settingsOf(tx, ctx);
    const issued = today();
    const invoice = await tx.financeInvoice.create({
      data: {
        organizationId: ctx.org, kind, customerId: order.customerId, orderId, title: order.title,
        paymentTerms: order.paymentTerms || settings.paymentTerms, notes: settings.invoiceNote, issuedOn: asDate(issued),
        dueOn: asDate(addDays(issued, customer.billing?.paymentDays ?? settings.paymentDays)), discount, ...sumsOf(sums), createdBy: ctx.userId,
      },
    });
    await tx.financeLine.createMany({ data: lineRows(ctx, { invoiceId: invoice.id }, rows, sums) });
    await tx.financeOrder.update({ where: { id: orderId }, data: { revision: { increment: 1 } } });
    await log(tx, ctx, "INVOICE_CREATED", "INVOICE", invoice.id, { order: order.number, kind, net: sums.net });
    return { invoiceId: invoice.id };
  });
}

const creditInput = z.object({ revision, amount: amount.optional(), reason: z.string().trim().min(3, "Bitte den Grund angeben.").max(500) }).strict();
/** Gutschrift über den Restbetrag (Storno) oder einen Teilbetrag exkl. MWST. */
async function createCredit(tx: Tx, ctx: Ctx, invoice: InvoiceFull, raw: unknown) {
  const data = creditInput.parse(raw);
  assertCreditable(invoice);
  await assertNotSettled(tx, ctx, invoice);
  const previous = invoice.credits.flatMap((c) => groupsOf(c.vatGroups));
  const rest = groupsOf(invoice.vatGroups).map((g) => {
    const used = previous.filter((p) => rateKey(p.rate) === rateKey(g.rate));
    return {
      rate: g.rate,
      net: cents(g.net) - used.reduce((a, u) => a + cents(u.net), 0n),
      vat: cents(g.vat) - used.reduce((a, u) => a + cents(u.vat), 0n),
    };
  }).filter((g) => g.net > 0n);
  const available = rest.reduce((a, g) => a + g.net, 0n);
  if (available <= 0n) throw new PolicyError("Diese Rechnung ist bereits vollständig gutgeschrieben.", 409);
  const net = data.amount ? cents(data.amount) : available;
  if (net > available) throw new PolicyError(`Höchstens CHF ${decimal(available)} exkl. MWST können noch gutgeschrieben werden.`, 409);
  const parts = allocate(net, rest.map((g) => g.net));
  // Wird ein Satz ganz gutgeschrieben, dann mit der ursprünglichen MWST: Das Storno geht auf den Rappen auf.
  const groups = rest.map((g, i) => ({ rate: g.rate, net: decimal(parts[i]), vat: decimal(parts[i] === g.net ? g.vat : vatOf(parts[i], g.rate)) }))
    .filter((g) => cents(g.net) > 0n);
  const sums = { net: add("0", ...groups.map((g) => g.net)), vat: add("0", ...groups.map((g) => g.vat)) };
  const full = !data.amount && !invoice.credits.length;
  const issued = today();
  const credit = await tx.financeInvoice.create({
    data: {
      organizationId: ctx.org, kind: "CREDIT", customerId: invoice.customerId, orderId: invoice.orderId, creditedId: invoice.id,
      title: invoice.title, reason: data.reason, issuedOn: asDate(issued), dueOn: asDate(issued), ...sums,
      total: add(sums.net, sums.vat), vatGroups: groups, createdBy: ctx.userId,
    },
  });
  await tx.financeLine.createMany({
    data: groups.map((g, i) => ({
      organizationId: ctx.org, invoiceId: credit.id, position: i + 1, unit: "Pauschal", quantity: "1", price: g.net, vatRate: g.rate, net: g.net,
      name: `${full ? "Storno der" : "Gutschrift zu"} Rechnung ${invoice.number} vom ${swissDate(invoice.issuedOn.toISOString())}`,
    })),
  });
  await log(tx, ctx, "CREDIT_CREATED", "INVOICE", credit.id, { invoice: invoice.number, reason: data.reason, net: sums.net });
  return { invoiceId: credit.id };
}
function assertCreditable(invoice: { status: string; kind: string; voidedAt: Date | null }) {
  if (invoice.status !== "FINAL" || invoice.kind === "CREDIT") throw new PolicyError("Nur abgeschlossene Rechnungen können gutgeschrieben werden.", 409);
  if (invoice.voidedAt) throw new PolicyError("Diese Rechnung ist bereits storniert.", 409);
}
/** Eine Schlussrechnung hat Akonto- und Teilrechnungen verrechnet; sie muss zuerst storniert werden. */
async function assertNotSettled(tx: Tx, ctx: Ctx, invoice: { id: string; kind: string; orderId: string | null }) {
  if (!invoice.orderId || !["DEPOSIT", "PARTIAL"].includes(invoice.kind)) return;
  const closing = await tx.financeInvoice.findFirst({
    where: { organizationId: ctx.org, orderId: invoice.orderId, kind: "CLOSING", voidedAt: null },
  });
  if (closing) throw new PolicyError("Diese Rechnung ist in der Schlussrechnung berücksichtigt. Bitte zuerst die Schlussrechnung stornieren oder ihren Entwurf löschen.", 409);
}

async function finalize(tx: Tx, ctx: Ctx, invoice: InvoiceFull) {
  if (invoice.status !== "DRAFT") throw new PolicyError("Diese Rechnung ist bereits abgeschlossen.", 409);
  const settings = await settingsOf(tx, ctx);
  const customer = await customerOf(tx, ctx, invoice.customerId);
  if (!invoice.title) throw new PolicyError("Bitte eine Projektbezeichnung erfassen.");
  assertLines(invoice.lines);
  assertAddresses(settings, customer, true);
  if (invoice.total.lte(0)) throw new PolicyError("Der Rechnungsbetrag muss grösser als 0 sein.");
  const issued = invoice.issuedOn.toISOString().slice(0, 10);
  if (issued > today()) throw new PolicyError("Das Rechnungsdatum liegt in der Zukunft.");
  const credit = invoice.kind === "CREDIT";
  const original = credit ? await invoiceOf(tx, ctx, invoice.creditedId!) : null;
  if (original) {
    assertCreditable(original);
    await assertNotSettled(tx, ctx, original);
  }
  const number = await nextNumber(tx, ctx, credit ? "CREDIT" : "INVOICE", issued);
  let reference = "";
  if (!credit) {
    reference = paymentReference(settings.iban, number);
    const issues = validateQrPayload(qrPayload(qrData({
      iban: settings.iban, creditor: companyAddress(settings), debtor: customerAddress(customer),
      amount: invoice.total.toFixed(2), reference, message: `Rechnung ${number}`,
    })), invoice.total.toFixed(2));
    if (issues.length) throw new PolicyError(`QR-Rechnung nicht möglich: ${issues.join(" ")}`);
  }
  const final = { ...invoice, number, reference };
  await storeDocument(tx, ctx, "INVOICE", invoice.id, 1, number,
    credit ? creditDocument(final, customer, settings) : invoiceDocument(final, customer, settings));
  await tx.financeInvoice.update({
    where: { id: invoice.id },
    data: { status: "FINAL", number, reference, finalizedAt: new Date(), finalizedBy: ctx.userId, revision: { increment: 1 } },
  });
  await log(tx, ctx, credit ? "CREDIT_FINALIZED" : "INVOICE_FINALIZED", "INVOICE", invoice.id, { number, total: invoice.total.toFixed(2) });
  if (original) {
    const credited = add(invoice.total.toFixed(2), ...original.credits.filter((c) => c.status === "FINAL").map((c) => c.total.toFixed(2)));
    if (compare(credited, original.total.toFixed(2)) >= 0) {
      await tx.financeInvoice.update({ where: { id: original.id }, data: { voidedAt: new Date(), revision: { increment: 1 } } });
      if (original.orderId) await tx.financeOrder.update({ where: { id: original.orderId }, data: { revision: { increment: 1 } } });
      await log(tx, ctx, "INVOICE_VOIDED", "INVOICE", original.id, { number: original.number, credit: number });
    }
  }
}

const paymentInput = z.object({ revision: revision.optional(), paidOn: day, amount, note: z.string().trim().max(500), requestKey: z.string().min(8).max(100) }).strict();
async function addPayment(tx: Tx, ctx: Ctx, invoice: InvoiceFull, raw: unknown) {
  const data = paymentInput.parse(raw);
  const existing = await tx.financePayment.findUnique({ where: { organizationId_requestKey: { organizationId: ctx.org, requestKey: data.requestKey } } });
  if (existing) {
    if (existing.invoiceId !== invoice.id || existing.amount.toFixed(2) !== decimal(cents(data.amount))) throw conflict();
    return;
  }
  const { open, state } = invoiceBalance(invoice);
  if (state === "DRAFT" || state === "CREDIT" || state === "VOID") throw new PolicyError("Zahlungen gibt es nur zu abgeschlossenen Rechnungen.", 409);
  if (data.paidOn > today()) throw new PolicyError("Das Zahlungsdatum liegt in der Zukunft.");
  if (compare(data.amount, open) > 0) throw new PolicyError(`Offen sind nur noch CHF ${open}. Bitte den Betrag prüfen.`, 409);
  const payment = await tx.financePayment.create({
    data: { organizationId: ctx.org, invoiceId: invoice.id, paidOn: asDate(data.paidOn), amount: data.amount, note: data.note, requestKey: data.requestKey, createdBy: ctx.userId },
  });
  await log(tx, ctx, "PAYMENT_ADDED", "INVOICE", invoice.id, { number: invoice.number, payment: payment.id, amount: payment.amount.toFixed(2) });
}
async function voidPayment(tx: Tx, ctx: Ctx, invoice: InvoiceFull, raw: unknown) {
  const data = z.object({ paymentId: idInput, reason: z.string().trim().min(3, "Bitte den Grund angeben.").max(500) }).strict().parse(raw);
  const payment = invoice.payments.find((p) => p.id === data.paymentId);
  if (!payment) throw new PolicyError("Zahlung nicht gefunden.", 404);
  if (payment.voidedAt) throw new PolicyError("Diese Zahlung ist bereits ungültig.", 409);
  await tx.financePayment.update({ where: { id: payment.id }, data: { voidedAt: new Date(), voidedBy: ctx.userId, voidReason: data.reason } });
  await log(tx, ctx, "PAYMENT_VOIDED", "INVOICE", invoice.id, { number: invoice.number, payment: payment.id, amount: payment.amount.toFixed(2), reason: data.reason });
}
/** Vorschlag: erste Erinnerung 10 Tage nach Fälligkeit, danach jeweils nach Ablauf der gesetzten Frist. */
export function reminderProposal(invoice: InvoiceFull, now = today()) {
  const { state, overdueDays } = invoiceBalance(invoice, now);
  const last = invoice.reminders.at(-1);
  if (state !== "OVERDUE" || (last?.level ?? 0) >= 3) return null;
  return {
    level: (last?.level ?? 0) + 1,
    suggested: last ? last.payUntil.toISOString().slice(0, 10) < now : overdueDays >= 10,
  };
}
async function addReminder(tx: Tx, ctx: Ctx, invoice: InvoiceFull) {
  const proposal = reminderProposal(invoice);
  if (!proposal) throw new PolicyError("Für diese Rechnung ist keine weitere Mahnung möglich.", 409);
  const settings = await settingsOf(tx, ctx);
  const customer = await customerOf(tx, ctx, invoice.customerId);
  assertAddresses(settings, customer, true);
  const issued = today();
  const reminder = await tx.financeReminder.create({
    data: {
      organizationId: ctx.org, invoiceId: invoice.id, level: proposal.level, issuedOn: asDate(issued), payUntil: asDate(addDays(issued, 10)),
      openAmount: invoiceBalance(invoice).open, createdBy: ctx.userId,
    },
  });
  await storeDocument(tx, ctx, "REMINDER", reminder.id, 1, `${invoice.number}-M${proposal.level}`, await reminderDocument(tx, ctx, invoice, reminder, customer, settings));
  await log(tx, ctx, "REMINDER_PREPARED", "INVOICE", invoice.id, { number: invoice.number, level: proposal.level });
}

const managerActions = new Set(["finalize", "credit", "payment", "void-payment", "reminder"]);
export function invoiceAction(userId: string, id: string, action: string, raw: unknown) {
  return change(userId, managerActions.has(action) ? "MANAGER" : "EDITOR", async (tx, ctx) => {
    const invoice = await invoiceOf(tx, ctx, id);
    const checked = () => {
      const { revision: rev } = z.object({ revision }).loose().parse(raw);
      if (rev !== invoice.revision) throw conflict();
    };
    if (action === "finalize") { checked(); await finalize(tx, ctx, invoice); }
    else if (action === "credit") { checked(); return createCredit(tx, ctx, invoice, raw); }
    else if (action === "payment") await addPayment(tx, ctx, invoice, raw);
    else if (action === "void-payment") await voidPayment(tx, ctx, invoice, raw);
    else if (action === "reminder") { checked(); await addReminder(tx, ctx, invoice); await tx.financeInvoice.update({ where: { id }, data: { revision: { increment: 1 } } }); }
    else if (action === "sent") {
      checked();
      if (invoice.status !== "FINAL") throw new PolicyError("Zuerst die Rechnung abschliessen.", 409);
      await tx.financeInvoice.update({ where: { id }, data: { sentAt: new Date(), revision: { increment: 1 } } });
      await log(tx, ctx, "INVOICE_MARKED_SENT", "INVOICE", id, { number: invoice.number });
    } else if (action === "delete") {
      checked();
      if (invoice.status !== "DRAFT") throw new PolicyError("Abgeschlossene Rechnungen können nicht gelöscht werden. Bitte stornieren.", 409);
      await log(tx, ctx, "INVOICE_DRAFT_DELETED", "INVOICE", id, { kind: invoice.kind, net: invoice.net.toFixed(2) });
      await tx.financeInvoice.delete({ where: { id } });
      if (invoice.orderId) await tx.financeOrder.update({ where: { id: invoice.orderId }, data: { revision: { increment: 1 } } });
      return { deleted: true };
    } else throw new PolicyError("Nicht gefunden.", 404);
    return dto(await invoiceOf(tx, ctx, id));
  });
}

export function saveRecurring(userId: string, raw: unknown, id?: string) {
  const { revision: rev, data } = z.object({ revision: revision.optional(), data: recurringInput }).strict().parse(raw);
  return change(userId, "EDITOR", async (tx, ctx) => {
    await customerOf(tx, ctx, data.customerId);
    const settings = await settingsOf(tx, ctx);
    const { lines, startsOn, endsOn, ...rest } = data;
    assertLines(lines);
    const sums = totals(lines, data.discount, settings.vatRates);
    const values = { ...rest, net: sums.net, startsOn: asDate(startsOn), endsOn: endsOn ? asDate(endsOn) : null };
    if (id) {
      const current = await tx.financeRecurring.findFirst({ where: { id, organizationId: ctx.org } });
      if (!current) throw new PolicyError("Abonnement nicht gefunden.", 404);
      if (current.revision !== rev) throw conflict();
      const moved = current.startsOn.getTime() !== values.startsOn.getTime() || current.months !== data.months;
      const latest = moved ? await tx.financeInvoice.aggregate({ where: { organizationId: ctx.org, recurringId: id }, _max: { recurringOn: true } }) : null;
      let next = startsOn;
      // Neuer Rhythmus: nie eine bereits verrechnete Periode wiederholen.
      if (latest?._max.recurringOn) for (let n = 1; asDate(next) <= latest._max.recurringOn; n++) next = addMonths(startsOn, n * data.months);
      await tx.financeRecurring.update({ where: { id }, data: { ...values, ...(moved ? { nextOn: asDate(next) } : {}), revision: { increment: 1 } } });
      await tx.financeLine.deleteMany({ where: { organizationId: ctx.org, recurringId: id } });
    } else {
      id = (await tx.financeRecurring.create({ data: { ...values, nextOn: asDate(startsOn), organizationId: ctx.org, createdBy: ctx.userId } })).id;
    }
    await tx.financeLine.createMany({ data: lineRows(ctx, { recurringId: id }, lines, sums) });
    await log(tx, ctx, "RECURRING_SAVED", "RECURRING", id, { title: data.title, active: data.active });
    return { id };
  });
}
/** Fällige Perioden als Entwürfe anlegen. Je Abo und Periode höchstens einer (eindeutiger Index). */
export function createDueRecurring(userId: string, now = today()) {
  return change(userId, "EDITOR", async (tx, ctx) => {
    const settings = await settingsOf(tx, ctx);
    const plans = await tx.financeRecurring.findMany({
      where: { organizationId: ctx.org, active: true, nextOn: { lte: asDate(now) } }, include: { lines: ordered, customer: { include: { billing: true } } },
    });
    const created: string[] = [];
    for (const plan of plans) {
      const start = plan.startsOn.toISOString().slice(0, 10);
      const lines = plan.lines.map(lineInput);
      const sums = totals(lines, plan.discount.toString());
      let next = plan.nextOn.toISOString().slice(0, 10);
      const step = (from: string) => {
        for (let n = 1; ; n++) { const candidate = addMonths(start, n * plan.months); if (candidate > from) return candidate; }
      };
      for (let guard = 0; guard < 24 && next <= now && (!plan.endsOn || asDate(next) <= plan.endsOn); guard++) {
        const following = step(next);
        const invoice = await tx.financeInvoice.create({
          data: {
            organizationId: ctx.org, customerId: plan.customerId, recurringId: plan.id, recurringOn: asDate(next), title: plan.title,
            notes: plan.notes || settings.invoiceNote, paymentTerms: settings.paymentTerms, servicePeriod: `${swissDate(next)} – ${swissDate(addDays(following, -1))}`,
            issuedOn: asDate(now), dueOn: asDate(addDays(now, plan.customer.billing?.paymentDays ?? settings.paymentDays)),
            discount: plan.discount, ...sumsOf(sums), createdBy: ctx.userId,
          },
        });
        await tx.financeLine.createMany({ data: lineRows(ctx, { invoiceId: invoice.id }, lines, sums) });
        await log(tx, ctx, "INVOICE_CREATED", "INVOICE", invoice.id, { recurring: plan.title, period: next });
        created.push(invoice.id);
        next = following;
      }
      await tx.financeRecurring.update({ where: { id: plan.id }, data: { nextOn: asDate(next) } });
    }
    return { created: created.length, invoiceIds: created };
  });
}
