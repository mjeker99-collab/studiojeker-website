// Abbildung eines Leads auf die Masterliste (15 Spalten) und XLSX-Tagesdatei.
import ExcelJS from "exceljs";
import type { Lead } from "@prisma/client";
import { industryByKey } from "./domain.js";
import { MARKER_PREFIX, REQUIRED_HEADERS, type SheetField } from "./sheets.js";

export function historyText(history: unknown): string {
  if (!Array.isArray(history)) return "";
  return history
    .map((h) => (typeof h === "object" && h ? `${(h as { at?: string }).at?.slice(0, 16) ?? ""} ${(h as { step?: string }).step ?? ""}` : String(h)))
    .join(" · ")
    .slice(0, 1500);
}

/**
 * A: Marketing/Kommunikation. B: andere belegte Funktion (GF, Inhaber, Verkauf …).
 * C: Funktion nicht veröffentlicht oder französischsprachige Website (Sprache vor Versand prüfen).
 */
export function leadPriority(lead: Pick<Lead, "role" | "verificationNote">): "A" | "B" | "C" {
  if (/französischsprachig/i.test(lead.verificationNote)) return "C";
  if (!lead.role.trim()) return "C";
  return /marketing|kommunikation/i.test(lead.role) ? "A" : "B";
}

export function leadSheetValues(lead: Lead): Record<SheetField, string> {
  const industry = industryByKey(lead.industryKey);
  const hints = [
    ...(lead.role.trim() ? [] : ["Funktion auf der Website nicht veröffentlicht (Regel «sofern vorhanden»)."]),
    `Branche: ${industry.label}`,
    `Region: ${lead.regionLabel}`,
    `Website: ${lead.website}`,
    `Verifikationsstatus: ${lead.verification === "VERIFIED" ? "verifiziert" : "offen"}${lead.verificationNote ? ` (${lead.verificationNote})` : ""}`,
    `Leistungsbezug: ${lead.serviceHook}`,
    `Recherchehistorie: ${historyText(lead.history)}`,
    "Öffentlich auffindbar ist keine Einwilligung. Keine Versandfreigabe.",
    `${MARKER_PREFIX} ${lead.researchId}`,
  ].join("\n");
  return {
    Person: `${lead.firstName} ${lead.lastName}`.trim(),
    Funktion: lead.role,
    Organisation: lead.organisation,
    Ort: lead.place,
    "E-Mail": lead.email,
    "Prüfstatus": lead.verification === "VERIFIED" ? "Verifiziert (offizielle Website)" : "Offen",
    "Prüfdatum": lead.checkedAt.toISOString().slice(0, 10),
    "Priorität": leadPriority(lead),
    "Quellen-URL": lead.sourceUrl,
    "Newsletter-Einwilligung": "Nein",
    "Akquise-Status": lead.contactStatus,
    Betreff: lead.subject,
    "E-Mail-Entwurf": lead.body,
    Herkunft: `Pipeline V2 Tagesrecherche ${lead.day}`,
    Hinweise: hints,
  };
}

export const EXTRA_XLSX_HEADERS = ["Branche", "Website", "Verifikationsstatus", "Leistungsbezug", "Recherchehistorie", "Recherche-ID"] as const;

export async function buildDayWorkbook(
  leads: Lead[],
  report: Record<string, string | number>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "StudioONE Leadrecherche V2";
  const sheet = workbook.addWorksheet("Kontakte");
  sheet.addRow([...REQUIRED_HEADERS, ...EXTRA_XLSX_HEADERS]);
  for (const lead of leads) {
    const values = leadSheetValues(lead);
    sheet.addRow([
      ...REQUIRED_HEADERS.map((h) => values[h]),
      industryByKey(lead.industryKey).label,
      lead.website,
      lead.verification === "VERIFIED" ? "verifiziert" : "offen",
      lead.serviceHook,
      historyText(lead.history),
      lead.researchId,
    ]);
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const rapport = workbook.addWorksheet("Tagesrapport");
  rapport.addRow(["Kennzahl", "Wert"]);
  for (const [key, value] of Object.entries(report)) rapport.addRow([key, value]);
  rapport.getRow(1).font = { bold: true };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Rücklesen der XLSX-Datei: welche Recherche-IDs sind vollständig enthalten? */
export async function readBackWorkbook(buffer: Buffer, expected: Lead[]): Promise<string[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.getWorksheet("Kontakte");
  if (!sheet) return [];
  const header = (sheet.getRow(1).values as unknown[]).slice(1).map(String);
  const idIdx = header.indexOf("Recherche-ID");
  const subjectIdx = header.indexOf("Betreff");
  const bodyIdx = header.indexOf("E-Mail-Entwurf");
  const emailIdx = header.indexOf("E-Mail");
  const confirmed: string[] = [];
  const byId = new Map(expected.map((l) => [l.researchId, l]));
  sheet.eachRow((row, n) => {
    if (n === 1) return;
    const cells = (row.values as unknown[]).slice(1).map((v) => (v === null || v === undefined ? "" : String(v)));
    const lead = byId.get(cells[idIdx]);
    if (lead && cells[subjectIdx] === lead.subject && cells[bodyIdx] === lead.body && cells[emailIdx] === lead.email) confirmed.push(lead.researchId);
  });
  return confirmed;
}
