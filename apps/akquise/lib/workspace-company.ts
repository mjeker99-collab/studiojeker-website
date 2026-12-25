import type { Limits } from "./product/limits";
import { setSenderResolver, type MailSender } from "./mail-signature";

/** Firma des geladenen Arbeitsstands im Browser. null = bestehende Einzelinstallation. */
export type WorkspaceCompany = {
  name: string;
  operator: boolean;
  admin: boolean;
  sender: MailSender | null;
  /** Funktionen des Abos. null = Betreiberin, ohne Einschränkung. */
  features?: string[] | null;
  credits?: { left: number; total: number; simulated: boolean; cost: Limits["cost"] } | null;
  problem?: string | null;
  needsSetup?: boolean;
  test?: { since: string | null; pilot?: boolean } | null;
};
let current: WorkspaceCompany | null = null;
export function setWorkspaceCompany(company: WorkspaceCompany | null) {
  current = company;
  setSenderResolver(() => company?.sender ?? null);
}
export const isCustomerCompany = () => Boolean(current && !current.operator);
export const companyLabel = () =>
  isCustomerCompany() ? current!.name : "Studiojeker";
export const senderLabel = () => {
  const sender = current?.sender;
  return sender
    ? [sender.name || sender.company, sender.email].filter(Boolean).join(" · ")
    : "Nora Jeker · njeker@studiojeker.ch";
};
/** Bereiche mit festen Studiojeker-Vorlagen oder -Quellen; für Kundenfirmen noch nicht neutral. */
const operatorSections = new Set(["Newsletter", "Kontakte finden"]);
/** Bereiche, die eine Funktion des Abos voraussetzen. Der Server prüft dasselbe. */
const planSections: Record<string, string> = {
  "Mail-Studio": "acquisition",
  Kontakte: "acquisition",
  Versandhistorie: "acquisition",
  Kampagnen: "campaigns",
  "Strategie & Konzepte": "campaigns",
};
export const sectionAvailable = (section: string) => {
  if (!isCustomerCompany()) return true;
  if (operatorSections.has(section)) return false;
  const feature = planSections[section];
  return !feature || !current!.features || current!.features.includes(feature);
};
export const mailSimulated = () => Boolean(isCustomerCompany() && current!.test && !current!.test.pilot);
export const companyCredits = () => (isCustomerCompany() ? (current!.credits ?? null) : null);
export const sentLabel = () => (mailSimulated() ? "Versand simuliert" : "Versandt");
