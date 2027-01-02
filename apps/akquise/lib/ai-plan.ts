/**
 * Vorbereitung der zentralen StudioONE-AI-Architektur (A2.1).
 *
 * Ein Auftrag wird als Arbeitsplan beschrieben: eine Liste von Schritten, je
 * mit Arbeitsbereich. In V1 (A2.1) entsteht genau ein Schritt: der Auftrag wird
 * an den passenden Arbeitsbereich übergeben und dort ausgeführt. Mehrere
 * Schritte über Studios hinweg, mit gemeinsamem Projektkontext und Freigabe des
 * Plans, folgen in A2.2/A2.3. Ein Plan behauptet nie, dass etwas erledigt ist.
 */
export type AiContext = {
  company: string;
  section?: string;
  projectId?: string;
  projectTitle?: string;
  customer?: string;
  campaign?: string;
};
export type AiPlanStep = {
  section: string;
  label: string;
  /** «uebergabe»: Auftrag wird im Arbeitsbereich fortgesetzt, nicht ausgeführt gemeldet. */
  action: "uebergabe";
};
export type AiPlan = {
  prompt: string;
  context: AiContext;
  steps: AiPlanStep[];
};

export function planTask(
  prompt: string,
  context: AiContext,
  route: (prompt: string) => string,
  label: (section: string) => string,
  forcedSection?: string,
): AiPlan {
  const section = forcedSection || route(prompt);
  return {
    prompt,
    context,
    steps: [{ section, label: label(section), action: "uebergabe" }],
  };
}
