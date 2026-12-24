/**
 * Testumgebung der Mandantenversion: Anwendung und Datenbank laufen im selben,
 * kostenlosen Dienst. Die Daten sind erfunden und beginnen bei jedem Start neu.
 * Es gibt keine Verbindung zur produktiven Datenbank und keinen Versand.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { configureRender } from "./config.mjs";

// Eine übergebene Datenbankadresse wird bewusst nie verwendet.
if (process.env.DATABASE_URL || process.env.MIGRATION_DATABASE_URL)
  throw new Error("Diese Testumgebung bringt ihre eigene Datenbank mit. DATABASE_URL entfernen.");
const secret = (bytes = 32) => randomBytes(bytes).toString("hex");
const port = 5499;
const owner = secret();
const app = secret();
const databaseDir = join(mkdtempSync(join(tmpdir(), "studioone-")), "db");
const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user: "verwaltung",
  password: owner,
  persistent: false,
  authMethod: "scram-sha-256",
  postgresFlags: [
    "-h", "127.0.0.1",
    "-c", "shared_buffers=24MB",
    "-c", "max_connections=30",
    "-c", "fsync=off",
    "-c", "max_wal_size=128MB",
    "-c", "max_worker_processes=2",
    "-c", "io_method=sync",
  ],
  onLog: () => {},
  onError: (e) => console.error("Testdatenbank:", String(e).slice(0, 300)),
});
await pg.initialise();
await pg.start();
const database = "studioone_tester_sandbox_2";
const admin = pg.getPgClient();
await admin.connect();
// Die Anwendung erhält ein Konto ohne Sonderrechte. Nur so greift die Trennung.
await admin.query(`CREATE ROLE studioone_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${app}'`);
await admin.query(`CREATE DATABASE ${database} OWNER studioone_app`);
await admin.end();

Object.assign(process.env, {
  DATABASE_URL: `postgresql://studioone_app:${app}@127.0.0.1:${port}/${database}?schema=public&connection_limit=8`,
  STUDIOONE_MULTI_TENANT: "true",
  STUDIOONE_TEST_SANDBOX: "true",
  TEST_ACCESS_CODE: secret(),
  ACCOUNT_ENCRYPTION_KEY: secret(),
  MAIL_MODE: "disabled",
  ENABLE_EMAIL_SENDING: "false",
  SMTP_CONFIGURATION_CONFIRMED: "false",
  CONTENT_AI_ENABLED: "true",
  AI_TEXT_PROVIDER: "simulated",
  STUDIO_LOCAL_ASSETS: "true",
  PRODUCT_SITE_ENABLED: "true",
  // Angezeigt auf jeder Seite, damit niemand den Neustart für Datenverlust hält.
  TEST_DATA_SINCE: new Date().toISOString(),
});
configureRender();
const run = (...args) => {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`Vorbereitung fehlgeschlagen: ${args[args.length - 1]}`);
};
run("node_modules/prisma/build/index.js", "migrate", "deploy");
// Trennung einschalten, als Eigentümer der Tabellen und nicht als Verwaltung.
const activation = pg.getPgClient(database);
await activation.connect();
await activation.query("SET ROLE studioone_app");
await activation.query(readFileSync("prisma/tenancy/activate.sql", "utf8"));
await activation.end();
// Testbilder und laufende Anwendung verwenden denselben Ordner.
rmSync(".local/studio-assets", { recursive: true, force: true });
mkdirSync(".local/studio-assets", { recursive: true });
rmSync(".render/runtime/.local", { recursive: true, force: true });
symlinkSync(resolve(".local"), ".render/runtime/.local");
run("--import", "tsx", "scripts/seed-tenants.ts");

const child = spawn(process.execPath, ["--max-old-space-size=256", "scripts/start-production.mjs"], {
  cwd: ".render/runtime",
  stdio: "inherit",
  env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=256" },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", async (code) => {
  await pg.stop().catch(() => {});
  process.exit(code ?? 1);
});
