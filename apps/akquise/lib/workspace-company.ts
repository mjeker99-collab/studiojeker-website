import { setSenderResolver, type MailSender } from "./mail-signature";

/** Firma des geladenen Arbeitsstands im Browser. null = bestehende Einzelinstallation. */
export type WorkspaceCompany = {
  name: string;
  operator: boolean;
  admin: boolean;
  sender: MailSender | null;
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
export const sectionAvailable = (section: string) =>
  !isCustomerCompany() || !operatorSections.has(section);
