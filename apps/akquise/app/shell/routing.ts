import { routeMarketingTask } from "@/lib/task-routing";
import { workspaceGroup } from "@/lib/workspace-navigation";

/** V1 routing on top of the existing marketing routing (unchanged for production). */
export function routeV1Task(input: string): string {
  const text = input.toLocaleLowerCase("de-CH");
  if (/offerte|rechnung|auftr(ä|a)ge?\b|verrechn/.test(text)) return "Business";
  if (/aufgaben|to-?do|was steht (heute )?an/.test(text)) return "Aufgaben";
  if (/auswert|statistik|kennzahl|erfolg|rentab/.test(text)) return "Analytics";
  return routeMarketingTask(input);
}

export function targetLabel(input: string) {
  const destination = routeV1Task(input);
  const section =
    destination === "Kontakte/Akquise" ? "Mail-Studio" : destination;
  return workspaceGroup(section)?.label || destination;
}
