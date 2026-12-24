import { readFileSync } from "node:fs";
// Google-Sheets-Anbindung über die native Sheets API v4 (Service-Konto).
// - Metadaten und Spalten werden bei jedem Lauf dynamisch geprüft.
// - Neue Zeilen werden blockweise angehängt (nie überschrieben).
// - Jeder Block wird zurückgelesen; erst dann gilt ein Lead als gespeichert.
// - Vor jedem Anhängen wird zurückgelesen, damit ein unklarer Schreibstatus
//   (z. B. Verbindungsabbruch) nie zu Doppelimporten führt.
import { JWT } from "google-auth-library";
import type { SheetTab } from "./dedupe.js";

export type SheetsFailureKind = "config" | "permission" | "provider" | "schema";

export class SheetsFailure extends Error {
  constructor(public kind: SheetsFailureKind, message: string) {
    super(message);
  }
}

export interface SheetMeta {
  title: string;
  sheetId: number;
  tabs: { title: string; sheetId: number; rows: number }[];
}

export interface SheetsGateway {
  meta(): Promise<SheetMeta>;
  readTab(title: string, maxRows?: number): Promise<string[][]>;
  append(tab: string, rows: string[][]): Promise<void>;
}

export const MARKER_PREFIX = "Recherche-ID:";

export function failureFromStatus(status: number, what: string): SheetsFailure {
  if (status === 401 || status === 403) {
    return new SheetsFailure("permission", `Google verweigert ${what} (HTTP ${status}). Die Tabelle muss für das Service-Konto freigegeben sein.`);
  }
  if (status === 404) return new SheetsFailure("permission", `Die Tabelle ist für das Service-Konto nicht sichtbar (HTTP 404).`);
  return new SheetsFailure("provider", `Google Sheets antwortet bei ${what} mit HTTP ${status}.`);
}

export interface GoogleSheetsConfig {
  spreadsheetId: string;
  clientEmail: string;
  privateKey: string;
  write: boolean;
  fetchImpl?: typeof fetch;
}

/** Liest den Dienstkonto-Schlüssel robust: JSON, JSON mit umschliessenden Anführungszeichen, Base64 oder Pfad (Render Secret File). */
export function parseServiceAccount(raw: string, readFile: (path: string) => string = (p) => readFileSync(p, "utf8")): {
  clientEmail: string;
  privateKey: string;
  problem: string;
} {
  let text = raw.trim();
  if (text.startsWith("/") && !text.includes("{")) {
    try {
      text = readFile(text).trim();
    } catch {
      return { clientEmail: "", privateKey: "", problem: "Schlüsseldatei nicht lesbar" };
    }
  }
  if ((text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"') && !text.startsWith('"{'))) {
    text = text.slice(1, -1).trim();
  }
  if (!text.startsWith("{") && /^[A-Za-z0-9+/=\s]+$/.test(text)) {
    try {
      text = Buffer.from(text, "base64").toString("utf8").trim();
    } catch {
      /* weiter mit Originaltext */
    }
  }
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first < 0 || last <= first) return { clientEmail: "", privateKey: "", problem: "kein JSON-Objekt gefunden" };
  text = text.slice(first, last + 1);
  let parsed: { client_email?: string; private_key?: string };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    try {
      // Häufiger Kopierfehler: echte Zeilenumbrüche im private_key statt \n.
      parsed = JSON.parse(text.replace(/\r?\n/g, "\\n")) as typeof parsed;
    } catch (error) {
      return { clientEmail: "", privateKey: "", problem: `JSON ungültig (${(error as Error).message.replace(/".*$/, "").slice(0, 80)})` };
    }
  }
  const clientEmail = parsed.client_email ?? "";
  const privateKey = parsed.private_key ?? "";
  const problem = !clientEmail ? "client_email fehlt" : !privateKey ? "private_key fehlt" : "";
  return { clientEmail, privateKey, problem };
}

export function googleConfigProblem(env: NodeJS.ProcessEnv = process.env): string {
  const spreadsheetId = env.LEAD_SHEET_ID || env.GOOGLE_SHEET_ID || "";
  if (!spreadsheetId) return "LEAD_SHEET_ID fehlt";
  if (!/^[\w-]+$/.test(spreadsheetId)) return "LEAD_SHEET_ID hat ein ungültiges Format";
  if (env.GOOGLE_CLIENT_EMAIL && env.GOOGLE_PRIVATE_KEY) return "";
  const raw = serviceAccountSource(env);
  if (!raw) return "GOOGLE_SERVICE_ACCOUNT_JSON fehlt";
  return parseServiceAccount(raw).problem;
}

/** Ort des Schlüssels: bevorzugt GOOGLE_SERVICE_ACCOUNT_JSON; ist dieser unbrauchbar, eine Alternative mit gültigem Schlüssel. */
const KEY_CANDIDATES = ["GOOGLE_SERVICE_ACCOUNT_JSON", "google-service-account.json", "GOOGLE_SERVICE_ACCOUNT", "GOOGLE_CREDENTIALS_JSON"];
export function serviceAccountSource(env: NodeJS.ProcessEnv = process.env, readFile?: (path: string) => string): string {
  const values = KEY_CANDIDATES.map((k) => env[k]).filter((v): v is string => Boolean(v && v.trim()));
  values.push("/etc/secrets/google-service-account.json");
  const usable = values.find((v) => {
    try {
      return !parseServiceAccount(v, readFile).problem;
    } catch {
      return false;
    }
  });
  return usable ?? env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "";
}

export function googleConfigFromEnv(env: NodeJS.ProcessEnv = process.env): GoogleSheetsConfig | null {
  const spreadsheetId = env.LEAD_SHEET_ID || env.GOOGLE_SHEET_ID || "";
  let clientEmail = env.GOOGLE_CLIENT_EMAIL || "";
  let privateKey = env.GOOGLE_PRIVATE_KEY || "";
  const source = serviceAccountSource(env);
  if (source && (!clientEmail || !privateKey)) {
    const parsed = parseServiceAccount(source);
    clientEmail ||= parsed.clientEmail;
    privateKey ||= parsed.privateKey;
  }
  if (!spreadsheetId || !clientEmail || !privateKey || !/^[\w-]+$/.test(spreadsheetId)) return null;
  return { spreadsheetId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n"), write: env.LEAD_SHEETS_WRITE === "true" };
}

export function googleSheetsGateway(config: GoogleSheetsConfig): SheetsGateway {
  const auth = new JWT({
    email: config.clientEmail,
    key: config.privateKey,
    scopes: [config.write ? "https://www.googleapis.com/auth/spreadsheets" : "https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const doFetch = config.fetchImpl ?? fetch;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}`;
  async function call(url: string, init: RequestInit, what: string): Promise<Response> {
    let token: string | null | undefined;
    try {
      token = (await auth.getAccessToken()).token;
    } catch (error) {
      throw new SheetsFailure("config", `Anmeldung des Service-Kontos fehlgeschlagen: ${(error as Error).message}`);
    }
    if (!token) throw new SheetsFailure("config", "Service-Konto liefert kein Zugriffstoken.");
    const response = await doFetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw failureFromStatus(response.status, what);
    return response;
  }
  return {
    async meta() {
      const res = await call(`${base}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.rowCount)`, {}, "das Lesen der Metadaten");
      const body = (await res.json()) as { properties?: { title?: string }; sheets?: { properties?: { sheetId?: number; title?: string; gridProperties?: { rowCount?: number } } }[] };
      const tabs = (body.sheets ?? []).map((s) => ({ title: s.properties?.title ?? "", sheetId: s.properties?.sheetId ?? -1, rows: s.properties?.gridProperties?.rowCount ?? 0 }));
      return { title: body.properties?.title ?? "", sheetId: -1, tabs };
    },
    async readTab(title, maxRows = 20000) {
      const range = encodeURIComponent(`'${title.replace(/'/g, "''")}'!A1:Z${maxRows}`);
      const res = await call(`${base}/values/${range}?valueRenderOption=FORMATTED_VALUE`, {}, `das Lesen von «${title}»`);
      const body = (await res.json()) as { values?: string[][] };
      return body.values ?? [];
    },
    async append(tab, rows) {
      if (!config.write) throw new SheetsFailure("config", "Schreiben in Google Sheets ist serverseitig nicht freigegeben (LEAD_SHEETS_WRITE).");
      const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1`);
      await call(
        `${base}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        { method: "POST", body: JSON.stringify({ values: rows }) },
        `das Anhängen an «${tab}»`,
      );
    },
  };
}

/** Testdouble mit steuerbaren Fehlern (Berechtigung, Abbruch nach Schreiben). */
export function memorySheets(
  tabs: SheetTab[],
  options: { permission?: boolean; failAppendAfterWrite?: number; readOnly?: boolean } = {},
): SheetsGateway & { appendCalls: number; tabs: SheetTab[] } {
  let crashes = options.failAppendAfterWrite ?? 0;
  const gateway = {
    appendCalls: 0,
    tabs,
    async meta() {
      if (options.permission) throw failureFromStatus(403, "das Lesen der Metadaten");
      return { title: "Testliste", sheetId: -1, tabs: tabs.map((t, i) => ({ title: t.title, sheetId: i === 0 ? 1025035369 : i, rows: t.rows.length })) };
    },
    async readTab(title: string) {
      if (options.permission) throw failureFromStatus(403, `das Lesen von «${title}»`);
      const tab = tabs.find((t) => t.title === title);
      if (!tab) throw new SheetsFailure("schema", `Blatt ${title} fehlt.`);
      return tab.rows.map((r) => [...r]);
    },
    async append(title: string, rows: string[][]) {
      if (options.permission || options.readOnly) throw failureFromStatus(403, `das Anhängen an «${title}»`);
      gateway.appendCalls += 1;
      const tab = tabs.find((t) => t.title === title);
      if (!tab) throw new SheetsFailure("schema", `Blatt ${title} fehlt.`);
      tab.rows.push(...rows.map((r) => [...r]));
      if (crashes > 0) {
        crashes -= 1;
        throw new SheetsFailure("provider", "Verbindung nach dem Schreiben abgebrochen (simuliert).");
      }
    },
  };
  return gateway;
}

export const REQUIRED_HEADERS = [
  "Person", "Funktion", "Organisation", "Ort", "E-Mail", "Prüfstatus", "Prüfdatum", "Priorität", "Quellen-URL",
  "Newsletter-Einwilligung", "Akquise-Status", "Betreff", "E-Mail-Entwurf", "Herkunft", "Hinweise",
] as const;

export type SheetField = (typeof REQUIRED_HEADERS)[number];

/** Spaltenpositionen dynamisch aus der Kopfzeile ermitteln. */
export function headerMap(header: string[]): { map: Map<SheetField, number>; missing: string[] } {
  const map = new Map<SheetField, number>();
  const missing: string[] = [];
  for (const field of REQUIRED_HEADERS) {
    const idx = header.findIndex((h) => (h ?? "").trim().toLowerCase() === field.toLowerCase());
    if (idx < 0) missing.push(field);
    else map.set(field, idx);
  }
  return { map, missing };
}

export function rowFor(values: Record<SheetField, string>, map: Map<SheetField, number>, width: number): string[] {
  const row = Array.from({ length: width }, () => "");
  for (const [field, idx] of map) row[idx] = values[field] ?? "";
  return row;
}

export function markerOf(row: string[], hintsIdx: number): string {
  return new RegExp(`${MARKER_PREFIX}\\s*([a-z0-9]+)`, "i").exec(row[hintsIdx] ?? "")?.[1] ?? "";
}
