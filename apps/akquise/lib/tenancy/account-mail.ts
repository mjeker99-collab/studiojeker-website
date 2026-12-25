import nodemailer from "nodemailer";
import { pilotProof } from "../config.mjs";
import { db } from "../db";
import { runAsSystem } from "./context";
import { assertPilotRecipient, publicMailHost } from "./sender";

/**
 * Mails von StudioONE an Kontoinhaber: Bestätigung, Einladung, Passwort.
 * Eigener Zugang (ACCOUNT_SMTP_*), nie der Mailserver von Studiojeker oder
 * einer Kundenfirma. Vorerst nur im Pilotnachweis eingeschaltet.
 */
export const accountMailReady = () => pilotProof();

/** Nach der Transaktion aufrufen. Der Link steht nur in der Mail, nie in der Datenbank. */
export async function sendAccountMail(mail: { id: string; recipient: string; subject: string; body: string }, link: string) {
  if (!accountMailReady()) return false;
  let status = "FAILED";
  try {
    assertPilotRecipient(mail.recipient);
    const env = process.env;
    const port = Number(env.ACCOUNT_SMTP_PORT);
    const connection = nodemailer.createTransport({
      host: await publicMailHost(env.ACCOUNT_SMTP_HOST!),
      port,
      secure: port === 465,
      requireTLS: true,
      auth: { user: env.ACCOUNT_SMTP_USER!, pass: env.ACCOUNT_SMTP_PASSWORD! },
      tls: { servername: env.ACCOUNT_SMTP_HOST!, minVersion: "TLSv1.2", rejectUnauthorized: true },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    try {
      const { accepted } = await connection.sendMail({
        from: { name: "StudioONE", address: env.ACCOUNT_MAIL_FROM! },
        to: mail.recipient,
        subject: mail.subject,
        text: `${mail.body}\n\n${link}\n\nDu hast das nicht verlangt? Dann kannst du diese Mail ignorieren.`,
      });
      if (accepted.length) status = "SENT";
    } finally {
      connection.close();
    }
  } catch (error) {
    // Name only: the message of a mail server can contain addresses or logins.
    console.error("Account mail failed", error instanceof Error ? error.name : "UnknownError");
  }
  await runAsSystem(() => db.accountMail.update({ where: { id: mail.id }, data: { status } }));
  return status === "SENT";
}
