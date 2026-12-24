// Datenbankstart: produktiv über DATABASE_URL (Render PostgreSQL).
// Nur für die isolierte Testumgebung: LEAD_EMBEDDED_DB=true startet ein
// lokales PostgreSQL im Container (Daten gehen bei Neu-Deploy verloren).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export async function bootDatabase(): Promise<void> {
  if (!process.env.DATABASE_URL && process.env.LEAD_EMBEDDED_DB === "true") {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const dir = path.resolve(process.env.LEAD_EMBEDDED_DIR || ".data/postgres");
    const port = Number(process.env.LEAD_EMBEDDED_PORT || 5439);
    const password = process.env.LEAD_EMBEDDED_PASSWORD || "leadrecherche-local";
    const pg = new EmbeddedPostgres({ databaseDir: dir, port, user: "leadrecherche", password, persistent: true, createPostgresUser: process.getuid?.() === 0, onLog: () => {}, onError: (e: unknown) => console.error(String(e)) });
    if (!existsSync(path.join(dir, "PG_VERSION"))) await pg.initialise();
    await pg.start();
    const client = pg.getPgClient();
    await client.connect();
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = 'leadrecherche'");
    if (!exists.rowCount) await client.query("CREATE DATABASE leadrecherche");
    await client.end();
    process.env.DATABASE_URL = `postgresql://leadrecherche:${encodeURIComponent(password)}@127.0.0.1:${port}/leadrecherche`;
    const stop = async () => { await pg.stop().catch(() => undefined); };
    process.once("exit", () => void stop());
    console.log("Eingebettete Testdatenbank gestartet (nur Testumgebung).");
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL fehlt.");
  if (process.env.LEAD_SKIP_MIGRATE !== "true") {
    const bin = path.resolve("node_modules/.bin/prisma");
    const result = spawnSync(bin, ["migrate", "deploy"], { stdio: "inherit", env: process.env });
    if (result.status !== 0) throw new Error("Datenbankmigration fehlgeschlagen.");
  }
}
