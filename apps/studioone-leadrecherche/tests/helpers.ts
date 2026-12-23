// Testumgebung: eingebettetes PostgreSQL, synthetische Websites (.example-
// ähnliche Testdomains), keine echten Netzwerkzugriffe, kein Google-Zugriff.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { PrismaClient } from "@prisma/client";
import { PoliteHttp, type FetchLike } from "../src/http.js";
import type { PipelineConfig, PipelineContext } from "../src/pipeline.js";
import type { SheetsGateway } from "../src/sheets.js";

let pg: EmbeddedPostgres | null = null;
let prisma: PrismaClient | null = null;

export async function setupDb(): Promise<PrismaClient> {
  if (prisma) return prisma;
  const dir = path.resolve(".data/test-pg");
  rmSync(dir, { recursive: true, force: true });
  const port = 5400 + Math.floor(Math.random() * 300);
  pg = new EmbeddedPostgres({ databaseDir: dir, port, user: "test", password: "test", persistent: false, createPostgresUser: process.getuid?.() === 0, onLog: () => {}, onError: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("leadtest");
  process.env.DATABASE_URL = `postgresql://test:test@127.0.0.1:${port}/leadtest`;
  const result = spawnSync(path.resolve("node_modules/.bin/prisma"), ["migrate", "deploy"], { env: process.env, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  prisma = new PrismaClient();
  return prisma;
}

export async function resetDb(db: PrismaClient): Promise<void> {
  await db.$executeRawUnsafe('TRUNCATE "Lead","Company","DedupeKey","LegacyGap","Job","Run","RunEvent","SourceState","SheetBatch","DailyReport","Setting","ReviewCase","ImportBatch" CASCADE');
}

export async function teardownDb(): Promise<void> {
  await prisma?.$disconnect();
  await pg?.stop();
  prisma = null;
  pg = null;
}

export type Route = { status?: number; body?: string; type?: string; headers?: Record<string, string>; throws?: boolean };

/** Synthetisches Web: URL → Antwort. robots.txt fehlt standardmässig (404 = erlaubt). */
export function fakeWeb(routes: Record<string, Route | ((init?: RequestInit) => Route)>): FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push(url);
    const entry = routes[url];
    const route = typeof entry === "function" ? entry(init) : entry;
    if (!route) return new Response("nicht gefunden", { status: 404, headers: { "content-type": "text/html" } });
    if (route.throws) throw new Error("ECONNRESET (simuliert)");
    return new Response(route.body ?? "", { status: route.status ?? 200, headers: { "content-type": route.type ?? "text/html; charset=utf-8", ...(route.headers ?? {}) } });
  }) as FetchLike & { calls: string[] };
  fn.calls = calls;
  return fn;
}

export function testHttp(fetchImpl: FetchLike): PoliteHttp {
  return new PoliteHttp({ fetchImpl, lookupHost: async () => ["8.8.8.8"], sleep: async () => {}, minIntervalMs: 0, retries: 1 });
}

export const testConfig: PipelineConfig = {
  poolTarget: 5000,
  companiesPerLead: 3,
  maxRequestsPerDay: 100000,
  sheetBlockSize: 2,
  sheetsTab: "Kontakte",
  exclusions: [],
  customers: [],
  requireMaster: false,
};

export function context(db: PrismaClient, fetchImpl: FetchLike, sheets: SheetsGateway | null = null): PipelineContext {
  return { prisma: db, http: testHttp(fetchImpl), sheets, config: { ...testConfig } };
}

export const MASTER_HEADER = ["Person", "Funktion", "Organisation", "Ort", "E-Mail", "Prüfstatus", "Prüfdatum", "Priorität", "Quellen-URL", "Newsletter-Einwilligung", "Akquise-Status", "Betreff", "E-Mail-Entwurf", "Herkunft", "Hinweise"];

export function sparqlResult(rows: { ehra: number; name: string; purpose: string; zip: string; city: string; form?: string; uid?: string }[]): string {
  return JSON.stringify({
    results: {
      bindings: rows.map((r) => ({
        company: { value: `https://register.ld.admin.ch/zefix/company/${r.ehra}` },
        name: { value: r.name },
        form: { value: `https://ld.admin.ch/ech/97/legalforms/${r.form ?? "0107"}` },
        purpose: { value: r.purpose },
        zip: { value: r.zip },
        city: { value: r.city },
        street: { value: "Teststrasse 1" },
        ...(r.uid ? { uid: { value: r.uid } } : {}),
      })),
    },
  });
}

/** Unternehmenswebsite mit Impressum und Teamseite. */
export function companySite(opts: { domain: string; name: string; zip: string; city: string; uid?: string; team: string; services: string }): Record<string, Route> {
  const base = `https://${opts.domain}`;
  return {
    [`${base}/`]: { body: `<html><body><h1>${opts.name}</h1><p>${opts.services}</p><nav><a href="/team">Unser Team</a> <a href="/impressum">Impressum</a></nav><footer>${opts.name}, Teststrasse 1, ${opts.zip} ${opts.city}</footer></body></html>` },
    [`${base}/team`]: { body: `<html><body><h2>Team</h2>${opts.team}</body></html>` },
    [`${base}/impressum`]: { body: `<html><body><p>${opts.name}</p><p>${opts.zip} ${opts.city}</p><p>${opts.uid ?? ""}</p><a href="mailto:info@${opts.domain}">info@${opts.domain}</a></body></html>` },
  };
}
