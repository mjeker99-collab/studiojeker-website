// HTTP-Dienst: Oberfläche «Leadrecherche», JSON-API, Cron-Endpunkt, Worker.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { PoliteHttp } from "./http.js";
import { googleConfigFromEnv, googleConfigProblem, googleSheetsGateway } from "./sheets.js";
import { pipelineConfigFromEnv, startOrResume, logEvent, type PipelineContext } from "./pipeline.js";
import { Engine } from "./engine.js";
import { dayStatus, periodStats, reportTable, reportText } from "./report.js";
import { activePromotion, loadSettings, saveSettings } from "./settings.js";
import { openReviewCases, resolveReviewCase } from "./review.js";
import { importLegacyFile } from "./legacy.js";
import { qualityIssues } from "./draft.js";
import { buildDayWorkbook } from "./export.js";
import { INDUSTRIES, REGIONS, industryByKey } from "./domain.js";
import { zurichDay } from "./time.js";
import { bootDatabase } from "./boot.js";

const publicDir = path.resolve(process.env.LEAD_PUBLIC_DIR || path.join(process.cwd(), "public"));

export function sessionToken(secret: string): string {
  return createHmac("sha256", secret).update("leadrecherche-ui-v1").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function cookie(req: IncomingMessage, name: string): string {
  const raw = req.headers.cookie ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return "";
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64_000) throw new Error("Anfrage zu gross.");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}

async function rawBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new Error("Datei zu gross.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

const STATIC: Record<string, string> = { "/": "index.html", "/index.html": "index.html", "/app.css": "app.css", "/app.js": "app.js" };
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8" };

export async function main(): Promise<void> {
  await bootDatabase();
  const prisma = db();
  const googleConfig = googleConfigFromEnv();
  console.log(
    googleConfig
      ? `Google-Dienstkonto aktiv: ${googleConfig.clientEmail} (Schreiben ${googleConfig.write ? "erlaubt" : "aus"}).`
      : `Kein Google-Dienstkonto nutzbar (${googleConfigProblem() || "unbekannt"}): Sheets-Abgleich und -Schreiben sind aus.`,
  );
  const ctx: PipelineContext = {
    prisma,
    http: new PoliteHttp({ minIntervalMs: Number(process.env.LEAD_MIN_INTERVAL_MS || 1500) }),
    sheets: googleConfig ? googleSheetsGateway({ ...googleConfig, write: false }) : null,
    sheetsTarget: googleConfig
      ? googleSheetsGateway({ ...googleConfig, spreadsheetId: process.env.LEAD_SHEET_TARGET_ID || googleConfig.spreadsheetId })
      : null,
    config: pipelineConfigFromEnv(),
  };
  const engine = new Engine(ctx, {
    workerId: `w-${process.pid}`,
    dailyHour: process.env.LEAD_DAILY_HOUR ? Number(process.env.LEAD_DAILY_HOUR) : -1,
    exportDir: process.env.LEAD_EXPORT_DIR || "",
    tickMs: 30_000,
    idleMs: 3_000,
    autoSchedule: process.env.LEAD_AUTO_SCHEDULE !== "false",
  });
  const password = process.env.LEAD_UI_PASSWORD || "";
  const secret = process.env.LEAD_SESSION_SECRET || password;
  const cronToken = process.env.LEAD_CRON_TOKEN || "";
  if (!password) console.warn("LEAD_UI_PASSWORD fehlt: Oberfläche bleibt gesperrt.");

  const authed = (req: IncomingMessage) => Boolean(password) && safeEqual(cookie(req, "lr_session"), sessionToken(secret));

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'");
    try {
      if (req.method === "GET" && STATIC[url.pathname]) {
        const file = STATIC[url.pathname];
        const content = await readFile(path.join(publicDir, file));
        res.writeHead(200, { "Content-Type": TYPES[file.split(".").pop()!], "Cache-Control": "no-cache" });
        res.end(content);
        return;
      }
      if (url.pathname === "/api/health") {
        await prisma.$queryRaw`SELECT 1`;
        json(res, 200, { ok: true, sheets: Boolean(ctx.sheets), sending: "deaktiviert (kein Versandpfad vorhanden)" });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/login") {
        const input = await body(req);
        if (!password || !safeEqual(String(input.password ?? ""), password)) {
          json(res, 401, { error: "Zugangscode stimmt nicht." });
          return;
        }
        res.setHeader("Set-Cookie", `lr_session=${sessionToken(secret)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000`);
        json(res, 200, { ok: true });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/internal/tick") {
        const auth = req.headers.authorization ?? "";
        if (!cronToken || !safeEqual(auth, `Bearer ${cronToken}`)) {
          json(res, 401, { error: "Nicht berechtigt." });
          return;
        }
        await startOrResume(ctx, zurichDay(), "cron");
        json(res, 202, { ok: true });
        return;
      }
      if (url.pathname.startsWith("/api/") && !authed(req)) {
        json(res, 401, { error: "Anmeldung nötig." });
        return;
      }
      const day = zurichDay();
      if (req.method === "GET" && url.pathname === "/api/status") {
        const status = await dayStatus(prisma, day, { sheetsConfigured: Boolean(ctx.sheets) });
        json(res, 200, { ...status, report: reportTable(status) });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/run/start") {
        await startOrResume(ctx, day, "manuell");
        json(res, 202, { ok: true });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/run/pause") {
        await prisma.run.updateMany({ where: { day, status: "RUNNING" }, data: { status: "PAUSED", pausedReason: "" } });
        await logEvent(ctx, day, "INFO", "RUN_PAUSE", "Recherche manuell pausiert.");
        json(res, 200, { ok: true });
        return;
      }
      const leadsMatch = /^\/api\/leads\/(\d{4}-\d{2}-\d{2})$/.exec(url.pathname);
      if (req.method === "GET" && leadsMatch) {
        const leads = await prisma.lead.findMany({ where: { day: leadsMatch[1], verification: "VERIFIED" }, orderBy: { createdAt: "desc" } });
        json(res, 200, {
          leads: leads.map((l) => ({
            id: l.id, organisation: l.organisation, person: `${l.firstName} ${l.lastName}`, role: l.role, email: l.email, place: l.place,
            region: l.regionLabel, industry: industryByKey(l.industryKey).label, sourceUrl: l.sourceUrl, subject: l.subject, body: l.body,
            editable: l.sheetsState === "PENDING",
            sheets: l.sheetsState === "CONFIRMED" ? "in Google Sheets bestätigt" : l.sheetsState === "APPENDED" ? "geschrieben, Rücklesen offen" : "noch nicht in Google Sheets",
          })),
        });
        return;
      }
      const editMatch = /^\/api\/leads\/([\w-]{10,40})$/.exec(url.pathname);
      if (req.method === "PUT" && editMatch) {
        const lead = await prisma.lead.findUnique({ where: { id: editMatch[1] } });
        if (!lead) { json(res, 404, { error: "Lead nicht gefunden." }); return; }
        if (lead.sheetsState !== "PENDING") { json(res, 409, { error: "Dieser Entwurf ist schon in Google Sheets. Bitte dort ändern, damit beide Stände gleich bleiben." }); return; }
        const input = await body(req);
        const subject = String(input.subject ?? "").trim();
        const text = String(input.body ?? "").replace(/\r/g, "").trim();
        const services = lead.serviceHook ? lead.serviceHook.replace(/\s*\(belegt auf.*\)$/, "").split(/, | und /) : [];
        const issues = qualityIssues({ subject, body: text }, { firstName: lead.firstName, lastName: lead.lastName, organisation: lead.organisation, services, industry: industryByKey(lead.industryKey), promotion: activePromotion((await loadSettings(prisma)).promotions, lead.day) });
        if (issues.length) { json(res, 422, { error: `Qualitätskontrolle: ${issues.join(" ")}` }); return; }
        await prisma.lead.update({ where: { id: lead.id }, data: { subject, body: text } });
        await logEvent(ctx, lead.day, "INFO", "DRAFT_EDIT", `Mailentwurf für ${lead.organisation} manuell angepasst (Qualitätskontrolle bestanden).`);
        json(res, 200, { ok: true });
        return;
      }
      if (url.pathname === "/api/settings") {
        if (req.method === "GET") {
          json(res, 200, { settings: await loadSettings(prisma), options: { regions: REGIONS.map((r) => ({ key: r.key, label: r.label })), industries: INDUSTRIES.map((i) => ({ key: i.key, label: i.label })) } });
          return;
        }
        if (req.method === "PUT") {
          const result = await saveSettings(prisma, await body(req));
          if (!result.ok) { json(res, 422, { error: result.error }); return; }
          await logEvent(ctx, day, "INFO", "SETTINGS", "Einstellungen geändert.");
          json(res, 200, result);
          return;
        }
      }
      if (req.method === "GET" && url.pathname === "/api/reviews") {
        json(res, 200, { cases: await openReviewCases(prisma) });
        return;
      }
      const reviewMatch = /^\/api\/reviews\/([\w-]{10,40})$/.exec(url.pathname);
      if (req.method === "POST" && reviewMatch) {
        const decision = String((await body(req)).decision ?? "");
        if (decision !== "NEW" && decision !== "DUPLICATE") { json(res, 422, { error: "Entscheid fehlt." }); return; }
        const ok = await resolveReviewCase(prisma, reviewMatch[1], decision);
        if (ok) await logEvent(ctx, day, "INFO", "REVIEW", `Prüffall entschieden: ${decision === "NEW" ? "neue Firma" : "Dublette"}.`);
        json(res, ok ? 200 : 409, ok ? { ok: true } : { error: "Prüffall ist schon entschieden." });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/import/legacy") {
        const name = (url.searchParams.get("name") ?? "import.xlsx").slice(0, 200);
        if (!/\.(xlsx|csv)$/i.test(name)) { json(res, 422, { error: "Bitte eine XLSX- oder CSV-Datei wählen." }); return; }
        const result = await importLegacyFile(prisma, await rawBody(req, 15_000_000), name);
        await logEvent(ctx, day, "INFO", "LEGACY_IMPORT", result.duplicateFile ? `Datei ${name} war schon importiert.` : `Datei ${name}: ${result.records} Datensätze, ${result.keys} neue Registereinträge, ${result.gaps} historische Nachträge.`);
        json(res, 200, result);
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/events") {
        const forDay = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("day") ?? "") ? url.searchParams.get("day")! : day;
        const events = await prisma.runEvent.findMany({ where: { day: forDay, NOT: { code: { startsWith: "COMPANY_" } } }, orderBy: { createdAt: "desc" }, take: 200 });
        json(res, 200, { events: events.map((e) => ({ at: e.createdAt.toISOString(), level: e.level, code: e.code, message: e.message })) });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/stats") {
        json(res, 200, { periods: await Promise.all([7, 30, 90].map((n) => periodStats(prisma, day, n))) });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/sync") {
        const batches = await prisma.sheetBatch.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
        json(res, 200, {
          readConfigured: Boolean(ctx.sheets),
          writeTarget: ctx.sheetsTarget ? (process.env.LEAD_SHEET_TARGET_ID ? "Test-Sheet" : "Masterliste") : "keins",
          writeAllowed: process.env.LEAD_SHEETS_WRITE === "true",
          problem: googleConfig ? "" : googleConfigProblem() || "Service-Konto fehlt",
          batches: batches.map((b) => ({ at: b.createdAt.toISOString(), status: b.status, message: b.message, rows: (b.researchIds as unknown[]).length })),
        });
        return;
      }
      const exportMatch = /^\/api\/export\/(\d{4}-\d{2}-\d{2})\.xlsx$/.exec(url.pathname);
      if (req.method === "GET" && exportMatch) {
        const leads = await prisma.lead.findMany({ where: { day: exportMatch[1], verification: "VERIFIED" }, orderBy: { createdAt: "asc" } });
        const status = await dayStatus(prisma, exportMatch[1], { sheetsConfigured: Boolean(ctx.sheets) });
        const buffer = await buildDayWorkbook(leads, reportTable(status));
        res.writeHead(200, {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Leads_${exportMatch[1]}.xlsx"`,
          "Cache-Control": "no-store",
        });
        res.end(buffer);
        return;
      }
      const reportMatch = /^\/api\/report\/(\d{4}-\d{2}-\d{2})\.txt$/.exec(url.pathname);
      if (req.method === "GET" && reportMatch) {
        const status = await dayStatus(prisma, reportMatch[1], { sheetsConfigured: Boolean(ctx.sheets) });
        const leads = await prisma.lead.findMany({ where: { day: reportMatch[1], verification: "VERIFIED" }, orderBy: { createdAt: "asc" } });
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end(reportText(status, leads));
        return;
      }
      json(res, 404, { error: "Nicht gefunden." });
    } catch (error) {
      console.error("[http]", (error as Error).message);
      json(res, 500, { error: "Interner Fehler. Die Recherche läuft weiter; bitte später neu laden." });
    }
  });
  const port = Number(process.env.PORT || 3200);
  server.listen(port, () => console.log(`Leadrecherche läuft auf Port ${port}.`));
  await engine.start();
  if (process.env.LEAD_START_ON_BOOT === "true") {
    // Nur Testumgebung: Tageslauf beim Start anstossen bzw. fortsetzen (idempotent)
    await startOrResume(ctx, zurichDay(), "testumgebung-start");
  }
  startStatusLog(ctx, engine);
  const shutdown = async () => {
    console.log("Beende Worker …");
    server.close();
    await engine.stop();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

/** Kompakte Statuszeile im Render-Log (für Betrieb und Abnahme). */
function startStatusLog(ctx: PipelineContext, engine: Engine): void {
  const keepAlive = process.env.LEAD_KEEPALIVE_URL || "";
  setInterval(async () => {
    try {
      const day = zurichDay();
      const s = await dayStatus(ctx.prisma, day, { sheetsConfigured: engine.sheetsConfigured });
      console.log(`[status] ${JSON.stringify({ day, run: s.run?.status ?? "keiner", pool: s.pool, processed: s.processedToday, verified: s.verifiedNew, open: s.openVerifications, duplicates: s.duplicates, excluded: s.excludedCustomers, sheets: s.sheetsConfirmed, xlsx: s.xlsxSaved, errors: s.errors, requests: s.requests, shortfall: s.shortfall, byIndustry: Object.fromEntries(s.byIndustry.map((b) => [b.key, `${b.delivered}/${b.quota}`])) })}`);
      if (keepAlive && s.run?.status === "RUNNING") await fetch(keepAlive).catch(() => undefined);
    } catch (error) {
      console.error("[status]", (error as Error).message);
    }
  }, Number(process.env.LEAD_STATUS_LOG_MS || 5 * 60_000)).unref();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
