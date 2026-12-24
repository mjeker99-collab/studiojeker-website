import { isolatedTestEnvironment, readMailConfig as serverMailConfig } from "../config.mjs";
import { setSenderResolver, type MailSender } from "../mail-signature";
import { currentTenant, isOperator, multiTenant } from "./context";

/** Echter Versand für Kundenfirmen: eigener Schalter, in jeder Testumgebung verboten. */
export const customerMailAllowed = () =>
  process.env.CUSTOMER_MAIL_SENDING === "true" && !isolatedTestEnvironment();
/** Simuliert: Die Mail wird vollständig aufgebaut, landet aber nur im Testpostfach der Firma. */
export const mailSimulated = () => multiTenant() && !isOperator() && isolatedTestEnvironment();

/** Der SMTP-Zugang des Servers gehört Studiojeker. Kundenfirmen nutzen nur ihren eigenen Absender. */
export function readMailConfig(): ReturnType<typeof serverMailConfig> {
  if (isOperator()) return serverMailConfig();
  const mail = currentTenant()!.mail;
  const ready =
    mail?.status === "VERIFIED" &&
    !mail.paused &&
    (mail.transport === "SIMULATED" ? isolatedTestEnvironment() : customerMailAllowed());
  return {
    mode: ready ? "production" : "disabled",
    smtpAllowed: ready,
    port: mail?.port ?? 0,
    secure: mail?.port === 465,
    testRecipients: [],
    dailyLimit: 100,
  };
}
export function companySender(): MailSender | null {
  if (!multiTenant() || isOperator()) return null;
  const { name, profile, mail } = currentTenant()!;
  return {
    name: profile.senderName,
    company: name,
    street: profile.street,
    place: profile.place,
    phone: profile.phone,
    // The verified address wins, so the signature never names another mailbox.
    email: mail?.status === "VERIFIED" ? mail.address : profile.senderEmail,
    website: profile.website,
    claim: profile.claim,
  };
}
export const senderAddress = () => {
  const sender = companySender();
  if (!sender) return "Nora Jeker <njeker@studiojeker.ch>";
  return { name: sender.name || sender.company, address: sender.email || "absender@example.invalid" };
};
/** Domain der Message-ID: die des eigenen Absenders, nie die einer anderen Firma. */
export const messageDomain = () => companySender()?.email.split("@")[1] || "studiojeker.ch";
setSenderResolver(companySender);
