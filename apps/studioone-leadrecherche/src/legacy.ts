// Kontrollierter Import historischer Recherchedateien und offener Nachträge.
// Jede Datei wird genau einmal übernommen (SHA-256). Bekannte Kontakte kommen
// ins Dublettenregister (Herkunft LEGACY), Zeilen mit Lücken werden als
// historische Nachträge separat geführt und nie als neue Tagesleads gezählt.
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import type { Db } from "./db.js";
import { recordsFromTab, storeKeys, type SheetTab } from "./dedupe.js";

export interface ImportResult {
  duplicateFile: boolean;
  sheets: number;
  records: number;
  keys: number;
  gaps: number;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("result" in value) return String(value.result ?? "");
    if (value instanceof Date) return value.toISOString().slice(0, 10);
  }
  return String(value);
}

export function parseCsv(text: string): string[][] {
  const delimiter = (text.split("\n")[0] ?? "").includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function tabsFromFile(buffer: Buffer, fileName: string): Promise<SheetTab[]> {
  if (/\.csv$/i.test(fileName)) return [{ title: fileName.replace(/\.csv$/i, ""), rows: parseCsv(buffer.toString("utf8").replace(/^\uFEFF/, "")) }];
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook.worksheets.map((sheet) => {
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values = row.values as ExcelJS.CellValue[];
      rows.push(values.slice(1).map(cellText));
    });
    return { title: sheet.name, rows };
  });
}

export async function importLegacyFile(prisma: Db, buffer: Buffer, fileName: string): Promise<ImportResult> {
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const seen = await prisma.importBatch.findUnique({ where: { sha256 } });
  if (seen) return { duplicateFile: true, sheets: seen.sheets, records: seen.records, keys: 0, gaps: seen.gaps };
  const safeName = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "import";
  const tabs = await tabsFromFile(buffer, safeName);
  let records = 0;
  let keys = 0;
  let gaps = 0;
  for (const tab of tabs) {
    const tabRecords = recordsFromTab(tab);
    records += tabRecords.length;
    keys += await storeKeys(prisma, tabRecords, `LEGACY:${safeName}`, `Historische Datei ${safeName}, Blatt ${tab.title}`);
    for (const gap of tabRecords.filter((r) => r.missing.length)) {
      const marker = `legacy:${sha256.slice(0, 12)}:${tab.title}:${gap.row}`;
      await prisma.legacyGap.upsert({
        where: { marker },
        create: { marker, tab: `${safeName} / ${tab.title}`, rowNumber: gap.row, person: gap.person ?? "", company: gap.organisation ?? "", missing: gap.missing.join(", ") },
        update: {},
      });
      gaps += 1;
    }
  }
  await prisma.importBatch.create({ data: { fileName: safeName, sha256, sheets: tabs.length, records, keys, gaps } });
  return { duplicateFile: false, sheets: tabs.length, records, keys, gaps };
}
