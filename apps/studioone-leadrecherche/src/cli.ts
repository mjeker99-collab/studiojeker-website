// Manueller Start/Wiederaufnahme ohne Webserver: npm run run:once -- [start|resume]
import { db, closeDb } from "./db.js";
import { PoliteHttp } from "./http.js";
import { googleConfigFromEnv, googleSheetsGateway } from "./sheets.js";
import { pipelineConfigFromEnv, startOrResume } from "./pipeline.js";
import { Engine } from "./engine.js";
import { dayStatus, reportText } from "./report.js";
import { zurichDay } from "./time.js";
import { bootDatabase } from "./boot.js";

await bootDatabase();
const prisma = db();
const google = googleConfigFromEnv();
const ctx = { prisma, http: new PoliteHttp(), sheets: google ? googleSheetsGateway({ ...google, write: false }) : null, sheetsTarget: google ? googleSheetsGateway({ ...google, spreadsheetId: process.env.LEAD_SHEET_TARGET_ID || google.spreadsheetId }) : null, config: pipelineConfigFromEnv() };
const engine = new Engine(ctx, { workerId: `cli-${process.pid}`, dailyHour: 0, exportDir: process.env.LEAD_EXPORT_DIR || "exports", tickMs: 30_000, idleMs: 1000, autoSchedule: false });
const day = zurichDay();
await startOrResume(ctx, day, process.argv[2] === "resume" ? "manuell-wiederaufnahme" : "manuell");
await engine.drain(day);
const status = await dayStatus(prisma, day, { sheetsConfigured: Boolean(google) });
const leads = await prisma.lead.findMany({ where: { day, verification: "VERIFIED" } });
console.log(reportText(status, leads));
await closeDb();
