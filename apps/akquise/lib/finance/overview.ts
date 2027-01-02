/** Lesender Teil: Arbeitsstand, Kennzahlen und CSV-Export. Alle Zahlen stammen aus den Belegen. */
import { z } from "zod";
import { db } from "../db";
import { PolicyError } from "../policy";
import { asDate, dto, financeContext, log, requireRole, type Ctx } from "./context";
import { day } from "./input";
import { invoiceBalance, orderBilling, reminderProposal } from "./invoices";
import { invoiceLabels, kindLabels, today } from "./labels";
import { add, cents, compare, decimal } from "./money";
import { offerExpired } from "./sales";
import { ordered, settingsOf } from "./shared";

const invoiceInclude = {
  lines: ordered,
  payments: { orderBy: { paidOn: "asc" as const } },
  reminders: { orderBy: { level: "asc" as const } },
  credits: { select: { id: true, number: true, status: true, net: true, vat: true, total: true, vatGroups: true } },
  order: { select: { id: true, number: true } },
  credited: { select: { id: true, number: true, issuedOn: true } },
};
const orderInclude = {
  lines: ordered,
  offer: { select: { id: true, number: true } },
  invoices: { include: { lines: ordered }, orderBy: { createdAt: "asc" as const } },
};
const loadInvoices = (ctx: Ctx, customerId?: string) =>
  db.financeInvoice.findMany({ where: { organizationId: ctx.org, ...(customerId ? { customerId } : {}) }, include: invoiceInclude, orderBy: [{ issuedOn: "desc" }, { createdAt: "desc" }] });
const loadOrders = (ctx: Ctx, customerId?: string) =>
  db.financeOrder.findMany({ where: { organizationId: ctx.org, ...(customerId ? { customerId } : {}) }, include: orderInclude, orderBy: { createdAt: "desc" } });
const billingView = (order: Awaited<ReturnType<typeof loadOrders>>[number]) => {
  const { billed, remaining, quantities, count, deposits } = orderBilling(order);
  return { billed, remaining, quantities, count, deposit: decimal(deposits.reduce((a, d) => a + d.net, 0n)) };
};

export async function financeState(userId: string) {
  const ctx = await financeContext(userId);
  const org = { organizationId: ctx.org };
  const [settings, customers, items, offers, orders, invoices, recurring, team, campaigns, series, confirmations] = await Promise.all([
    settingsOf(db, ctx),
    db.customer.findMany({ where: org, orderBy: { name: "asc" }, select: { id: true, name: true, status: true, contactName: true, contactEmail: true, billing: true } }),
    db.financeItem.findMany({ where: org, orderBy: [{ category: "asc" }, { number: "asc" }] }),
    db.financeOffer.findMany({ where: org, include: { lines: ordered, order: { select: { id: true, number: true } } }, orderBy: { createdAt: "desc" } }),
    loadOrders(ctx),
    loadInvoices(ctx),
    db.financeRecurring.findMany({ where: org, include: { lines: ordered }, orderBy: { nextOn: "asc" } }),
    db.financeAccess.findMany({ where: org, select: { role: true, user: { select: { id: true, name: true } } } }),
    db.campaign.findMany({ where: org, select: { id: true, title: true, customerId: true }, orderBy: { updatedAt: "desc" } }),
    db.studioSeries.findMany({ where: org, select: { id: true, title: true, customerId: true }, orderBy: { createdAt: "desc" } }),
    db.financeDocument.findMany({ where: { ...org, kind: "ORDER" }, select: { entityId: true, version: true } }),
  ]);
  const now = today();
  return {
    today: now,
    role: ctx.role,
    settings: dto(settings),
    customers: dto(customers),
    items: dto(items),
    offers: offers.map((o) => ({ ...dto(o), state: offerExpired(o) ? ("EXPIRED" as const) : o.status })),
    orders: orders.map((o) => {
      const { invoices: linked, ...rest } = o;
      return {
        ...dto(rest),
        billing: billingView(o),
        invoiceIds: linked.map((i) => i.id),
        confirmation: Math.max(0, ...confirmations.filter((c) => c.entityId === o.id).map((c) => c.version)),
      };
    }),
    invoices: invoices.map((i) => ({ ...dto(i), balance: invoiceBalance(i, now), reminder: reminderProposal(i, now) })),
    recurring: dto(recurring),
    team: team.map((t) => ({ id: t.user.id, name: t.user.name, role: t.role })),
    projects: [
      ...campaigns.map((p) => ({ kind: "CAMPAIGN" as const, label: "Kampagne", ...p })),
      ...series.map((p) => ({ kind: "SERIES" as const, label: "Content-Projekt", ...p })),
    ],
  };
}
export type FinanceState = Awaited<ReturnType<typeof financeState>>;

const filterInput = z.object({ from: day, to: day, customer: z.string().max(100).optional() })
  .refine((v) => v.to >= v.from, "Das Ende des Zeitraums liegt vor dem Beginn.");
function monthsOf(from: string, to: string) {
  const result: string[] = [];
  let [y, m] = from.split("-").map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7) && result.length < 120) {
    result.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y++; }
  }
  return result;
}
export async function financeDashboard(userId: string, raw: unknown) {
  const { from, to, customer } = filterInput.parse(raw);
  const ctx = await financeContext(userId);
  const now = today();
  const scope = { organizationId: ctx.org, ...(customer ? { customerId: customer } : {}) };
  const [invoices, orders, offers] = await Promise.all([loadInvoices(ctx, customer), loadOrders(ctx, customer), db.financeOffer.findMany({ where: scope })]);
  const within = (d: Date) => d >= asDate(from) && d <= asDate(to);
  const sum = (values: string[]) => add("0", ...values);
  const final = invoices.filter((i) => i.status === "FINAL");
  // Gutschriften mindern Volumen und Umsatz im Monat ihres Datums.
  const signed = (i: (typeof final)[number], key: "net" | "total") => (i.kind === "CREDIT" ? "-" : "") + i[key].toFixed(2);
  const period = final.filter((i) => within(i.issuedOn));
  const payments = final.flatMap((i) => i.payments.filter((p) => !p.voidedAt && within(p.paidOn)));
  const month = (d: Date) => d.toISOString().slice(0, 7);
  const group = (key: (m: string) => boolean) => ({
    volume: sum(period.filter((i) => key(month(i.issuedOn))).map((i) => signed(i, "total"))),
    revenue: sum(period.filter((i) => key(month(i.issuedOn))).map((i) => signed(i, "net"))),
    payments: sum(payments.filter((p) => key(month(p.paidOn))).map((p) => p.amount.toFixed(2))),
  });
  const months = monthsOf(from, to).map((m) => ({ month: m, ...group((v) => v === m) }));
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))].map((y) => ({ year: y, ...group((v) => v.startsWith(y)) }));
  const balances = final.map((i) => ({ i, b: invoiceBalance(i, now) }));
  // Guthaben (negativer Restbetrag) mindern die Forderungen nicht, sie werden separat gezeigt.
  const open = balances.filter(({ b }) => compare(b.open, "0") > 0);
  const overdue = open.filter(({ b }) => b.state === "OVERDUE");
  const issued = offers.filter((o) => o.status !== "DRAFT" && within(o.issuedOn));
  const pending = issued.filter((o) => o.status === "SENT" && !offerExpired(o));
  const running = orders.filter((o) => o.status === "OPEN");
  const total = <T extends { total: { toFixed(n: number): string } }>(rows: T[]) => sum(rows.map((r) => r.total.toFixed(2)));
  return {
    today: now, from, to, months, years,
    period: { invoices: period.filter((i) => i.kind !== "CREDIT").length, ...group(() => true) },
    offers: { count: issued.length, volume: sum(issued.map((o) => o.net.toFixed(2))), pending: pending.length, pendingVolume: sum(pending.map((o) => o.net.toFixed(2))), accepted: issued.filter((o) => o.status === "ACCEPTED").length },
    now: {
      open: { count: open.length, total: sum(open.map(({ b }) => b.open)) },
      overdue: { count: overdue.length, total: sum(overdue.map(({ b }) => b.open)) },
      credit: decimal(balances.filter(({ b }) => compare(b.open, "0") < 0).reduce((a, { b }) => a - cents(b.open), 0n)),
      orders: { count: running.length, total: total(running), net: sum(running.map((o) => o.net.toFixed(2))), remaining: sum(running.map((o) => billingView(o).remaining)) },
      drafts: invoices.filter((i) => i.status === "DRAFT").length,
    },
  };
}
export type FinanceDashboard = Awaited<ReturnType<typeof financeDashboard>>;

/** Zellen, die Excel als Formel ausführen würde, werden als Text gekennzeichnet. */
export function csv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    let text = String(value).replace(/\r?\n/g, " ");
    if (/^[=+\-@\t]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return /[";]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `\uFEFF${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}
export async function financeExport(userId: string, kind: string) {
  const ctx = await financeContext(userId);
  requireRole(ctx, "MANAGER");
  const now = today();
  const invoices = (await loadInvoices(ctx)).filter((i) => i.status === "FINAL");
  const names = new Map((await db.customer.findMany({ where: { organizationId: ctx.org }, select: { id: true, name: true, billing: { select: { customerNumber: true } } } })).map((c) => [c.id, c]));
  const d = (value: Date) => value.toISOString().slice(0, 10);
  let rows: (string | number)[][];
  if (kind === "open")
    rows = [
      ["Rechnungsnummer", "Art", "Kundennummer", "Kunde", "Rechnungsdatum", "Faellig am", "Tage ueberfaellig", "Rechnungsbetrag CHF", "Bezahlt CHF", "Gutgeschrieben CHF", "Offen CHF", "Mahnstufe", "Status", "Referenz"],
      ...invoices.map((i) => ({ i, b: invoiceBalance(i, now) })).filter(({ b }) => compare(b.open, "0") !== 0).map(({ i, b }) => [
        i.number!, kindLabels[i.kind], names.get(i.customerId)?.billing?.customerNumber ?? "", names.get(i.customerId)?.name ?? "", d(i.issuedOn), d(i.dueOn),
        b.overdueDays, i.total.toFixed(2), b.paid, b.credited, b.open, i.reminders.at(-1)?.level ?? 0, invoiceLabels[b.state], i.reference,
      ]),
    ];
  else if (kind === "invoices")
    // Eine Zeile je MWST-Satz, damit die Buchhaltung direkt damit arbeiten kann.
    rows = [
      ["Nummer", "Art", "Korrigiert", "Kundennummer", "Kunde", "Datum", "Faellig am", "MWST-Satz", "Netto CHF", "MWST CHF", "Brutto CHF", "Storniert"],
      ...invoices.flatMap((i) => (i.vatGroups as { rate: string; net: string; vat: string }[]).map((g) => {
        const sign = i.kind === "CREDIT" ? "-" : "";
        return [i.number!, kindLabels[i.kind], i.credited?.number ?? "", names.get(i.customerId)?.billing?.customerNumber ?? "", names.get(i.customerId)?.name ?? "",
          d(i.issuedOn), d(i.dueOn), g.rate, sign + g.net, sign + g.vat, sign + add(g.net, g.vat), i.voidedAt ? "ja" : "nein"];
      })),
    ];
  else if (kind === "payments")
    rows = [
      ["Zahlungsdatum", "Rechnungsnummer", "Kunde", "Betrag CHF", "Bemerkung", "Ungueltig", "Grund"],
      ...invoices.flatMap((i) => i.payments.map((p) => [d(p.paidOn), i.number!, names.get(i.customerId)?.name ?? "", p.amount.toFixed(2), p.note, p.voidedAt ? "ja" : "nein", p.voidReason])),
    ];
  else throw new PolicyError("Nicht gefunden.", 404);
  await log(db, ctx, "EXPORTED", "EXPORT", kind, { rows: rows.length - 1 });
  return { text: csv(rows), name: `${{ open: "offene-posten", invoices: "rechnungen", payments: "zahlungen" }[kind]}-${now}.csv` };
}
