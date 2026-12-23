import { readMailConfig as serverMailConfig } from "../config.mjs";
import { setSenderResolver, type MailSender } from "../mail-signature";
import { currentTenant, isOperator, multiTenant } from "./context";

/** Der SMTP-Zugang gehört Studiojeker. Kundenfirmen haben keinen aktiven Versand. */
export function readMailConfig(): ReturnType<typeof serverMailConfig> {
  if (isOperator()) return serverMailConfig();
  return {
    mode: "disabled",
    smtpAllowed: false,
    port: 0,
    secure: false,
    testRecipients: [],
    dailyLimit: 20,
  };
}
export function companySender(): MailSender | null {
  if (!multiTenant() || isOperator()) return null;
  const { name, profile } = currentTenant()!;
  return {
    name: profile.senderName,
    company: name,
    street: profile.street,
    place: profile.place,
    phone: profile.phone,
    email: profile.senderEmail,
    website: profile.website,
    claim: profile.claim,
  };
}
export const senderAddress = () => {
  const sender = companySender();
  if (!sender) return "Nora Jeker <njeker@studiojeker.ch>";
  return { name: sender.name || sender.company, address: sender.email || "absender@example.invalid" };
};
setSenderResolver(companySender);
