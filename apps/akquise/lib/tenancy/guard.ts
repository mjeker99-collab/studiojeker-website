import { db } from "../db";

/** Bereitschaft nur, wenn die Datenbank die Trennung wirklich erzwingt. */
export async function assertSeparation() {
  const [state] = await db.$queryRaw<{ privileged: boolean; open: bigint; protected: bigint }[]>`
    SELECT
      (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) AS privileged,
      (SELECT count(*) FROM pg_class c
        WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace
          AND left(c.relname, 1) <> '_'
          AND NOT (c.relrowsecurity AND c.relforcerowsecurity)) AS open,
      (SELECT count(*) FROM pg_class c
        WHERE c.relkind = 'r' AND c.relnamespace = current_schema()::regnamespace
          AND c.relrowsecurity) AS protected`;
  // Zero protected tables would mean the check itself looked at nothing.
  if (state.privileged || Number(state.open) || !Number(state.protected))
    throw new Error("Firmentrennung ist in der Datenbank nicht vollständig aktiv.");
}
