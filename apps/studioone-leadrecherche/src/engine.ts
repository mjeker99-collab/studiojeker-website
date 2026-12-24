// Laufzeit: acht regionale Recherche-Agenten plus ein System-Worker, Takt für Planung,
// automatische tägliche Ausführung und Abschluss (Sheets, XLSX, Rapport).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { REGIONS } from "./domain.js";
import { claim, complete, fail, recoverExpired, type ClaimedJob } from "./queue.js";
import {
  handleDedupeSync,
  handlePoolPage,
  handleResearchCompany,
  handleSheetsSync,
  logEvent,
  maybeFinish,
  planResearch,
  releaseQueued,
  setCheckpoint,
  startOrResume,
  reclassifyPool,
  excludeFrenchLeads,
  type PipelineContext,
} from "./pipeline.js";
import { buildDayWorkbook, readBackWorkbook } from "./export.js";
import { dayStatus, reportTable } from "./report.js";
import { zurichDay, zurichHour } from "./time.js";
import { loadSettings } from "./settings.js";

export interface EngineOptions {
  workerId: string;
  /** Feste Startstunde; -1 = aus den Einstellungen (Standard 08:00 Europe/Zurich). */
  dailyHour: number;
  exportDir: string;
  tickMs: number;
  idleMs: number;
  autoSchedule: boolean;
}

export class Engine {
  private running = false;
  private loops: Promise<void>[] = [];
  private requestsSeen = 0;
  private finalizing = new Set<string>();

  constructor(readonly ctx: PipelineContext, readonly options: EngineOptions) {}

  get sheetsConfigured(): boolean {
    return Boolean(this.ctx.sheets);
  }

  async handle(job: ClaimedJob): Promise<void> {
    switch (job.type) {
      case "POOL_PAGE":
        return handlePoolPage(this.ctx, job);
      case "DEDUPE_SYNC":
        return handleDedupeSync(this.ctx, job);
      case "RESEARCH_COMPANY":
        return handleResearchCompany(this.ctx, job);
      case "SHEETS_SYNC":
        await this.finalize(job.day);
        return;
    }
  }

  /** Verarbeitet einen Job; ein Fehler betrifft nur diesen Job. */
  async step(owner: string, filter: Parameters<typeof claim>[2]): Promise<boolean> {
    const prisma = this.ctx.prisma;
    const job = await claim(prisma, owner, filter);
    if (!job) return false;
    const run = await prisma.run.findUnique({ where: { day: job.day } });
    if (job.type === "RESEARCH_COMPANY" && run && run.status !== "RUNNING") {
      // pausiert/abgeschlossen: Job zurückstellen statt verarbeiten
      await prisma.job.update({ where: { id: job.id }, data: { status: "QUEUED", leaseOwner: "", leaseUntil: null, attempts: { decrement: 1 }, runAfter: new Date(Date.now() + 60_000) } });
      return false;
    }
    try {
      await this.handle(job);
      await complete(prisma, job, owner);
    } catch (error) {
      const outcome = await fail(prisma, job, owner, error);
      await logEvent(this.ctx, job.day, outcome === "DEAD" ? "ERROR" : "WARN", `JOB_${job.type}`, `${job.type} ${outcome === "DEAD" ? "endgültig fehlgeschlagen" : "wird wiederholt"}: ${(error as Error).message}`, String(job.payload.companyId ?? ""));
      if (outcome === "DEAD" && job.type === "RESEARCH_COMPANY") {
        await prisma.company.updateMany({ where: { id: String(job.payload.companyId) }, data: { status: "ERROR", statusReason: (error as Error).message.slice(0, 500), researchedAt: new Date() } });
      }
    }
    await this.persistRequests(job.day);
    return true;
  }

  private async persistRequests(day: string): Promise<void> {
    const delta = this.ctx.http.requests - this.requestsSeen;
    if (delta <= 0) return;
    this.requestsSeen = this.ctx.http.requests;
    await this.ctx.prisma.$executeRaw`UPDATE "Run" SET checkpoint = jsonb_set(checkpoint, '{requests}', to_jsonb(COALESCE((checkpoint->>'requests')::int, 0) + ${delta}::int)) WHERE day = ${day}`;
  }

  /** Arbeitet die Queue ab, bis nichts mehr fällig ist (für CLI und Tests). */
  async drain(day: string, maxSteps = 100_000): Promise<void> {
    for (let i = 0; i < maxSteps; i += 1) {
      const did = await this.step(this.options.workerId, {});
      if (!did) {
        await planResearch(this.ctx, day);
        const more = await this.step(this.options.workerId, {});
        if (!more) break;
      }
    }
    if (await maybeFinish(this.ctx, day)) await this.finalize(day);
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await recoverExpired(this.ctx.prisma);
    // Neue Branchenzuordnung sofort auf den bestehenden Vorrat anwenden (einmal je Version).
    await reclassifyPool(this.ctx, zurichDay()).catch((error) => console.error(`[engine] Neuzuordnung fehlgeschlagen: ${(error as Error).message}`));
    await excludeFrenchLeads(this.ctx, zurichDay()).catch((error) => console.error(`[engine] Ausschluss FR fehlgeschlagen: ${(error as Error).message}`));
    // Acht regionale Rechercheagenten; Branchenkontingente steuert die Planung.
    for (const region of REGIONS) {
      this.loops.push(this.loop(`${this.options.workerId}:${region.key}`, { types: ["RESEARCH_COMPANY"], regionKey: region.key }));
    }
    this.loops.push(this.loop(`${this.options.workerId}:system`, { types: ["POOL_PAGE", "DEDUPE_SYNC", "SHEETS_SYNC"] }));
    this.loops.push(this.tickLoop());
  }

  async stop(): Promise<void> {
    this.running = false;
    await Promise.allSettled(this.loops);
    this.loops = [];
  }

  private async loop(owner: string, filter: Parameters<typeof claim>[2]): Promise<void> {
    while (this.running) {
      try {
        const did = await this.step(owner, filter);
        if (!did) await sleep(this.options.idleMs);
      } catch (error) {
        console.error(`[worker ${owner}]`, (error as Error).message);
        await sleep(this.options.idleMs * 3);
      }
    }
  }

  private async tickLoop(): Promise<void> {
    while (this.running) {
      try {
        await this.tick();
      } catch (error) {
        console.error("[tick]", (error as Error).message);
      }
      await sleep(this.options.tickMs);
    }
  }

  /** Takt: Wiederanlauf, Zeitplan, Planung, Abschluss. */
  async tick(now = new Date()): Promise<void> {
    const prisma = this.ctx.prisma;
    await recoverExpired(prisma, now);
    const day = zurichDay(now);
    const settings = await loadSettings(prisma);
    if (this.options.autoSchedule && zurichHour(now) >= (this.options.dailyHour >= 0 ? this.options.dailyHour : settings.dailyHour)) {
      const run = await prisma.run.findUnique({ where: { day } });
      if (!run) await startOrResume(this.ctx, day, "zeitplan");
    }
    const running = await prisma.run.findMany({ where: { status: "RUNNING" } });
    for (const run of running) {
      if (run.day < day) {
        // Kalendertag vorbei: offen gebliebene Fehlmenge ausweisen, nichts übertragen
        await prisma.run.update({ where: { day: run.day }, data: { status: "COMPLETED", finishedAt: now } });
        await releaseQueued(prisma, run.day);
        await logEvent(this.ctx, run.day, "WARN", "RUN_DAY_END", "Kalendertag beendet. Fehlmenge im Rapport ausgewiesen.");
        await this.finalize(run.day);
        continue;
      }
      await planResearch(this.ctx, run.day);
      if (await maybeFinish(this.ctx, run.day)) await this.finalize(run.day);
    }
  }

  /** Abschluss: Sheets schreiben + rücklesen, XLSX erstellen + rücklesen, Rapport. */
  async finalize(day: string): Promise<void> {
    if (this.finalizing.has(day)) return;
    this.finalizing.add(day);
    try {
      const prisma = this.ctx.prisma;
      let sheetsBlocker = "";
      try {
        const result = await handleSheetsSync(this.ctx, day);
        sheetsBlocker = result.blocker;
        if (result.appended || result.confirmed) await logEvent(this.ctx, day, "INFO", "SHEETS", `${result.appended} Zeilen angehängt, ${result.confirmed} rückgelesen und bestätigt.`);
      } catch (error) {
        sheetsBlocker = (error as Error).message;
        await logEvent(this.ctx, day, "ERROR", "SHEETS", `Google Sheets: ${sheetsBlocker} Gespeicherte Zahl bleibt bis zur Rücklesebestätigung unverändert.`);
      }
      const leads = await prisma.lead.findMany({ where: { day, verification: "VERIFIED" }, orderBy: { createdAt: "asc" } });
      const status = await dayStatus(prisma, day, { sheetsConfigured: this.sheetsConfigured });
      const buffer = await buildDayWorkbook(leads, reportTable({ ...status, xlsxSaved: leads.length }));
      const confirmed = await readBackWorkbook(buffer, leads);
      if (this.options.exportDir) {
        await mkdir(this.options.exportDir, { recursive: true });
        await writeFile(path.join(this.options.exportDir, `Leads_${day}.xlsx`), buffer);
      }
      await setCheckpoint(prisma, day, { xlsxConfirmed: confirmed.length, sheetsBlocker });
      const finalStatus = await dayStatus(prisma, day, { sheetsConfigured: this.sheetsConfigured });
      const data = { ...reportTable(finalStatus), sheetsBlocker } as unknown as Prisma.InputJsonValue;
      await prisma.dailyReport.upsert({ where: { day }, create: { day, data }, update: { data } });
    } finally {
      this.finalizing.delete(day);
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
