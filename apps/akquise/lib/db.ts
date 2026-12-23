import { PrismaClient } from "@prisma/client";
import { multiTenant, scope, TenantError } from "./tenancy/context";
const globalDb = globalThis as unknown as { db?: PrismaClient };
const datasourceUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : undefined;
if (process.env.DATABASE_CONNECTION_LIMIT) {
  const limit = Number(process.env.DATABASE_CONNECTION_LIMIT);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10)
    throw new Error("DATABASE_CONNECTION_LIMIT muss 1 bis 10 sein.");
  datasourceUrl?.searchParams.set("connection_limit", String(limit));
}
const client =
  globalDb.db ??
  new PrismaClient({ datasourceUrl: datasourceUrl?.toString() });
if (process.env.NODE_ENV !== "production") globalDb.db = client;

/**
 * Mandantenbetrieb: Jede Abfrage läuft in einer Transaktion, die zuerst die
 * Firma setzt. PostgreSQL (Row Level Security, prisma/tenancy/activate.sql)
 * gibt danach nur Zeilen dieser Firma frei, auch bei vergessenem Filter,
 * verschachtelten Abfragen und Roh-SQL. Ohne Firma wird nichts ausgeführt.
 */
type Query = () => ReturnType<PrismaClient["$executeRaw"]>;
function setting() {
  const current = scope();
  if (!current) throw new TenantError("Datenbankzugriff ohne Firma verweigert.");
  const org = "tenant" in current ? current.tenant.organizationId : "";
  const system = "system" in current ? "on" : "";
  return { org, system };
}
type Setting = ReturnType<typeof setting>;
const apply = (tx: Pick<PrismaClient, "$executeRaw">, s: Setting) =>
  tx.$executeRaw`SELECT set_config('app.org', ${s.org}, true), set_config('app.system', ${s.system}, true)`;

/** Lazy like a Prisma promise, so it can also be passed to $transaction([...]). */
class ScopedQuery {
  private started?: Promise<unknown>;
  constructor(
    readonly build: Query,
    readonly scope: Setting,
  ) {}
  private run() {
    return (this.started ??= client
      .$transaction([apply(client, this.scope), this.build()])
      .then(([, result]) => result));
  }
  then(...args: Parameters<Promise<unknown>["then"]>) {
    return this.run().then(...args);
  }
  catch(...args: Parameters<Promise<unknown>["catch"]>) {
    return this.run().catch(...args);
  }
  finally(...args: Parameters<Promise<unknown>["finally"]>) {
    return this.run().finally(...args);
  }
  readonly [Symbol.toStringTag] = "ScopedQuery";
}
type Callable = Record<string, (...args: unknown[]) => unknown>;
const raw = new Set(["$queryRaw", "$executeRaw", "$queryRawUnsafe", "$executeRawUnsafe"]);
const scoped = new Proxy(client, {
  get(target, name: string) {
    const value = (target as unknown as Record<string, unknown>)[name];
    if (name === "$transaction")
      return async (work: unknown, options?: object) => {
        const current = setting();
        if (Array.isArray(work)) {
          const [, ...results] = await client.$transaction([
            apply(client, current),
            ...work.map((q) => {
              if (!(q instanceof ScopedQuery))
                throw new TenantError("Abfrage ohne Firmenbezug.");
              return q.build();
            }),
          ]);
          return results;
        }
        return client.$transaction(async (tx) => {
          await apply(tx, current);
          return (work as (tx: unknown) => Promise<unknown>)(tx);
        }, options);
      };
    if (raw.has(name))
      return (...args: unknown[]) =>
        new ScopedQuery(
          () => (value as (...a: unknown[]) => ReturnType<Query>).apply(target, args),
          setting(),
        );
    if (typeof name !== "string" || name.startsWith("$") || typeof value !== "object" || !value)
      return typeof value === "function" ? value.bind(target) : value;
    return new Proxy(value as Callable, {
      get(model, operation: string) {
        const method = model[operation];
        if (typeof method !== "function") return method;
        return (...args: unknown[]) =>
          new ScopedQuery(
            () => method.apply(model, args) as ReturnType<Query>,
            setting(),
          );
      },
    });
  },
});
export const db: PrismaClient = multiTenant() ? scoped : client;
