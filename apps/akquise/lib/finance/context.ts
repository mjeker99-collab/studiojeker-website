import { Prisma, type FinanceRole } from "@prisma/client";
import { db } from "../db";
import { allowedAccount } from "../config.mjs";
import { PolicyError } from "../policy";

/** Das Modul bleibt aus, bis es ausdrücklich eingeschaltet wird, und gilt dann nur für die genannten Firmen. */
export const financeEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.FINANCE_MODULE_ENABLED === "true";
export const financeOrganizations = (env: Record<string, string | undefined> = process.env) =>
  (env.FINANCE_ORGANIZATIONS || "studiojeker").split(",").map((v) => v.trim()).filter(Boolean);

export type Tx = Prisma.TransactionClient;
export type Ctx = { org: string; userId: string; userName: string; role: FinanceRole };
const rank: Record<FinanceRole, number> = { VIEWER: 0, EDITOR: 1, MANAGER: 2 };

/** Einzige Quelle für Firma und Rolle. Angaben aus dem Browser zählen nie. */
export async function financeContext(userId: string, tx: Tx = db): Promise<Ctx> {
  if (!financeEnabled()) throw new PolicyError("Nicht gefunden.", 404);
  const access = await tx.financeAccess.findUnique({
    where: { userId },
    include: { user: true },
  });
  if (
    !access?.user.active ||
    !allowedAccount(access.user) ||
    !financeOrganizations().includes(access.organizationId)
  )
    throw new PolicyError("Du hast keinen Zugriff auf Aufträge & Finanzen.", 403);
  return { org: access.organizationId, userId, userName: access.user.name, role: access.role };
}
export async function financeRole(userId: string) {
  try {
    return (await financeContext(userId)).role;
  } catch (e) {
    if (e instanceof PolicyError) return null;
    throw e;
  }
}
export function requireRole(ctx: Ctx, role: FinanceRole) {
  if (rank[ctx.role] < rank[role])
    throw new PolicyError(
      role === "MANAGER"
        ? "Das darf nur, wer Finanzverantwortung hat."
        : "Du darfst Finanzdaten nur ansehen.",
      403,
    );
}
/**
 * Jede Änderung läuft in einer Transaktion mit frischer Rechteprüfung. Die Sperre
 * reiht Änderungen derselben Firma ein: keine doppelten Nummern, keine doppelte
 * Umwandlung, keine Überfakturierung bei gleichzeitigem Klicken.
 */
export function change<T>(userId: string, role: FinanceRole, work: (tx: Tx, ctx: Ctx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      const ctx = await financeContext(userId, tx);
      requireRole(ctx, role);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"finance:" + ctx.org}))`;
      return work(tx, ctx);
    },
    { timeout: 30000, maxWait: 15000 },
  );
}
export const log = (tx: Tx, ctx: Ctx, action: string, entity: string, entityId: string, detail: Prisma.InputJsonValue = {}) =>
  tx.financeAudit.create({
    data: { organizationId: ctx.org, userId: ctx.userId, userName: ctx.userName, action, entity, entityId, detail },
  });

const prefix = { OFFER: "OF", ORDER: "AU", INVOICE: "RE", CREDIT: "GS" } as const;
/** Nur innerhalb der Transaktion aufrufen, die den Beleg schreibt: Bricht sie ab, bleibt keine Lücke. */
export async function nextNumber(tx: Tx, ctx: Ctx, kind: keyof typeof prefix, day: string) {
  const year = Number(day.slice(0, 4));
  const [row] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "FinanceSequence" ("organizationId", "kind", "year", "last") VALUES (${ctx.org}, ${kind}, ${year}, 1)
    ON CONFLICT ("organizationId", "kind", "year") DO UPDATE SET "last" = "FinanceSequence"."last" + 1
    RETURNING "last"`;
  return `${prefix[kind]}-${year}-${String(row.last).padStart(4, "0")}`;
}
export const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

const moneyKeys = new Set(["net", "vat", "total", "price", "amount", "openAmount"]);
type Plain<T> = T extends Prisma.Decimal | Date
  ? string
  : T extends (infer U)[]
    ? Plain<U>[]
    : T extends object
      ? { [K in keyof T]: Plain<T[K]> }
      : T;
/** Dezimalwerte und Daten als Zeichenketten: nichts wird im Browser zu Gleitkomma. */
export function dto<T>(value: T, key = ""): Plain<T> {
  if (Prisma.Decimal.isDecimal(value))
    return (moneyKeys.has(key) ? value.toFixed(2) : value.toString()) as Plain<T>;
  if (value instanceof Date) {
    const iso = value.toISOString();
    return (/(On|Until)$/.test(key) ? iso.slice(0, 10) : iso) as Plain<T>;
  }
  if (Array.isArray(value)) return value.map((v) => dto(v, key)) as Plain<T>;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, dto(v, k)])) as Plain<T>;
  return value as Plain<T>;
}
