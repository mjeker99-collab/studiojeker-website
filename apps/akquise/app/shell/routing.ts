import { activeNavId, navGroupOf, navItem } from "@/lib/v1-navigation";
import { routeMarketingTask } from "@/lib/task-routing";
import { workspaceGroup } from "@/lib/workspace-navigation";

/** V1 routing on top of the existing marketing routing (unchanged for production). */
export function routeV1Task(input: string): string {
  const text = input.toLocaleLowerCase("de-CH");
  if (/offerte|rechnung|auftr(ä|a)ge?\b|verrechn/.test(text)) return "Business";
  if (/aufgaben|to-?do|was steht (heute )?an/.test(text)) return "Aufgaben";
  if (/auswert|statistik|kennzahl|erfolg|rentab/.test(text)) return "Analytics";
  if (
    /\bcontent\b|inhalte? (erstellen|produzieren)|text(e)? (schreiben|erstellen)/.test(
      text,
    )
  )
    return "Content-Studio";
  return routeMarketingTask(input);
}

export function targetLabel(input: string) {
  const destination = routeV1Task(input);
  return sectionLabel(
    destination === "Kontakte/Akquise" ? "Mail-Studio" : destination,
  );
}

/** Lesbarer Name eines Arbeitsbereichs nach Navigation D+ («Gruppe · Eintrag»). */
export function sectionLabel(section: string) {
  const id = activeNavId(section, null);
  const item = id ? navItem(id) : undefined;
  const group = id ? navGroupOf(id) : undefined;
  if (item && group) return `${group.label} · ${item.label}`;
  if (item) return item.label;
  if (section === "Content-Studio") return "Content Studio";
  return workspaceGroup(section)?.label || section;
}
