import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { randomInt } from "node:crypto";
import nodemailer from "nodemailer";
import { z } from "zod";
import type { Prisma, UserRole } from "@prisma/client";
import { appOrigin, isolatedTestEnvironment, pilotProof, pilotRecipient } from "../config.mjs";
import { db } from "../db";
import type { OutboundMessage } from "../mail";
import { mailImageAttachments } from "../mail-images";
import { signedMessage } from "../mail-signature";
import { PolicyError } from "../policy-error";
import { suppress } from "../workflow";
import { currentTenant, isOperator, multiTenant, orgId, runAsTenant } from "./context";
import { openSecret, sealSecret, sha256 } from "./crypto";
import { customerMailAllowed, senderAddress } from "./mail";
import { isAdmin } from "./roles";
import { loadTenant } from "./session";

type Actor = { id: string; role: UserRole };
type Login = { user: string; password: string };
type Row = Prisma.MailSenderGetPayload<object>;
const secretName = () => `mail-sender:${orgId()}`;

function assertAdmin(actor: Actor) {
  if (isOperator()) throw new PolicyError("Der Absender von Studiojeker wird hier nicht geändert.", 403);
  if (!isAdmin(actor.role)) throw new PolicyError("Das darf nur die Firmen-Administration.", 403);
}
const log = (userId: string, action: string, detail: Prisma.InputJsonObject = {}) =>
  db.audit.create({ data: { userId, action, entityId: orgId(), detail } });

// ---- Verbindung ----

const internal = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const)
  internal.addSubnet(net, bits, "ipv4");
/** Letzte Sperre vor dem Mailserver: Im Pilotnachweis gehen Mails nur an eigene Testpostfächer. */
export function assertPilotRecipient(address: string) {
  if (pilotProof() && !pilotRecipient(address))
    throw new PolicyError("Im Pilotnachweis gehen Mails nur an die freigegebenen Testpostfächer.", 403);
}
/** Nur öffentliche Mailserver. Verhindert Zugriffe auf interne Adressen des Betreibers. */
export async function publicMailHost(host: string, resolve = lookup) {
  const refuse = () => new PolicyError("Dieser Mailserver ist nicht erreichbar oder nicht erlaubt.");
  if (isIP(host)) throw refuse();
  // Resolved once and connected by address: the name cannot change in between.
  const found = await resolve(host, { family: 4 }).catch(() => null);
  if (!found || internal.check(found.address, "ipv4")) throw refuse();
  return found.address;
}
async function transport(row: Row) {
  if (row.transport === "SIMULATED") {
    if (!isolatedTestEnvironment()) throw new PolicyError("Simulierter Versand nur in der Testumgebung.", 403);
    return nodemailer.createTransport({ streamTransport: true, buffer: true });
  }
  if (!customerMailAllowed()) throw new PolicyError("Externer Versand ist für Kundenfirmen nicht freigegeben.", 403);
  const { user, password } = JSON.parse(openSecret(row.encrypted, secretName())) as Login;
  return nodemailer.createTransport({
    host: await publicMailHost(row.host),
    port: row.port,
    secure: row.port === 465,
    requireTLS: true,
    auth: { user, pass: password },
    tls: { servername: row.host, minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
async function deliver(row: Row, mail: { to: string; subject: string; text: string; html?: string; attachments?: { filename?: string | false; content: Buffer }[]; messageId?: string; headers?: Record<string, string> }) {
  assertPilotRecipient(mail.to);
  const connection = await transport(row);
  try {
    const result = await connection.sendMail({
      ...mail,
      from: { ...(senderAddress() as { name: string }), address: row.address },
      envelope: { from: row.address, to: [mail.to] },
    });
    if (row.transport === "SIMULATED") {
      const files = (mail.attachments ?? []).map((a) => a.filename || "Bild");
      await db.accountMail.create({
        data: {
          organizationId: orgId(),
          recipient: mail.to,
          subject: mail.subject,
          body: mail.text + (files.length ? `\n\nAnhänge: ${files.join(", ")}` : ""),
          status: "SIMULATED",
        },
      });
      return { accepted: [mail.to], rejected: [] as string[] };
    }
    const sent = result as unknown as { accepted: unknown[]; rejected: unknown[] };
    return { accepted: sent.accepted.map(String), rejected: sent.rejected.map(String) };
  } finally {
    connection.close();
  }
}

// ---- Versand einer freigegebenen Mail ----

/** Frisch aus der Datenbank: Der Versandstopp wirkt sofort, auch auf laufende Hintergrundarbeit. */
export async function assertSenderActive(tx: Pick<Prisma.TransactionClient, "mailSender">) {
  if (!multiTenant() || isOperator()) return;
  const row = await tx.mailSender.findUnique({ where: { organizationId: orgId() } });
  if (row?.status !== "VERIFIED") throw new PolicyError("Zeitplan pausiert: Der Absender ist nicht bestätigt.", 409);
  if (row.paused) throw new PolicyError("Zeitplan pausiert: Der Versandstopp ist aktiv.", 409);
}
export async function sendForCompany(message: OutboundMessage) {
  const row = await db.mailSender.findUnique({ where: { organizationId: orgId() } });
  if (row?.status !== "VERIFIED" || row.paused || message.test)
    throw new PolicyError("Für diese Firma ist kein Versand aktiv.", 403);
  const link = unsubscribeLink(message.recipient);
  return deliver(row, {
    to: message.recipient,
    subject: message.subject,
    ...signedMessage(message.body, false, link),
    attachments: await mailImageAttachments(message.body),
    messageId: message.messageId,
    headers: {
      "List-Unsubscribe": `<${link.replace("/abmelden?", "/api/abmelden?")}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });
}

// ---- Einrichtung ----

const address = z.string().trim().toLowerCase().email().max(254);
const senderInput = z
  .object({
    address,
    host: z.string().trim().toLowerCase().regex(/^(?=.{4,200}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Bitte den Namen des Mailservers eingeben, z. B. mail.firma.ch."),
    port: z.union([z.literal(465), z.literal(587)]),
    user: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(500),
  })
  .strict();
export async function senderState() {
  if (!multiTenant() || isOperator()) return null;
  const row = await db.mailSender.findUnique({ where: { organizationId: orgId() } });
  return {
    simulated: isolatedTestEnvironment(),
    released: isolatedTestEnvironment() || customerMailAllowed(),
    sender: row && { address: row.address, host: row.host, status: row.status, paused: row.paused, verifiedAt: row.verifiedAt },
  };
}
/** Jede Änderung hebt die Bestätigung auf. Erst der Code aus dem Postfach schaltet den Versand frei. */
export async function saveSender(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const sandbox = isolatedTestEnvironment();
  let data: { address: string; transport: string; host: string; port: number; encrypted: string };
  if (sandbox) {
    const input = z.object({ address }).strict().parse(raw);
    if (!/\.example$/.test(input.address))
      throw new PolicyError("Die Testumgebung nimmt nur erfundene Adressen an, die auf «.example» enden.");
    data = { address: input.address, transport: "SIMULATED", host: "", port: 0, encrypted: "" };
  } else {
    if (!customerMailAllowed()) throw new PolicyError("Der Mailversand für Kundenfirmen ist noch nicht freigegeben.", 403);
    const { user, password, ...input } = senderInput.parse(raw);
    await publicMailHost(input.host);
    data = { ...input, transport: "SMTP", encrypted: sealSecret(JSON.stringify({ user, password } satisfies Login), secretName()) };
  }
  // Studiojeker's own mailboxes never become the sender of another company.
  if (/@(.+\.)?studiojeker\.ch$/.test(data.address))
    throw new PolicyError("Diese Adresse gehört zu einer anderen Firma.", 403);
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const state = {
    ...data,
    status: "UNVERIFIED",
    verifiedAt: null,
    paused: false,
    codeHash: sha256(`${orgId()}:${code}`),
    codeExpiresAt: new Date(Date.now() + 30 * 60000),
    codeTries: 0,
    updatedBy: actor.id,
  };
  const row = await db.mailSender.upsert({
    where: { organizationId: orgId() },
    create: { organizationId: orgId(), ...state },
    update: state,
  });
  await log(actor.id, "MAIL_SENDER_SAVED", { address: row.address, transport: row.transport });
  try {
    await deliver(row, {
      to: row.address,
      subject: "StudioONE: Absender bestätigen",
      text: `Der Bestätigungscode für ${currentTenant()!.name} lautet ${code}. Er gilt 30 Minuten.`,
    });
  } catch {
    throw new PolicyError("Der Mailserver hat die Testmail nicht angenommen. Bitte prüfe Server, Benutzername und Passwort.", 502);
  }
  return { ok: true };
}
export async function confirmSender(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const { code } = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Der Code hat sechs Ziffern.") }).strict().parse(raw);
  const where = { organizationId: orgId(), status: "UNVERIFIED", codeExpiresAt: { gt: new Date() }, codeTries: { lt: 5 } };
  // Count the attempt first, so that parallel guesses cannot exceed the limit.
  const { count } = await db.mailSender.updateMany({ where, data: { codeTries: { increment: 1 } } });
  if (!count) throw new PolicyError("Der Code ist abgelaufen. Bitte speichere den Absender erneut.", 410);
  const done = await db.mailSender.updateMany({
    where: { organizationId: orgId(), status: "UNVERIFIED", codeHash: sha256(`${orgId()}:${code}`) },
    data: { status: "VERIFIED", verifiedAt: new Date(), codeHash: null, codeExpiresAt: null },
  });
  if (!done.count) throw new PolicyError("Der Code stimmt nicht.", 400);
  await log(actor.id, "MAIL_SENDER_VERIFIED");
  return { ok: true };
}
/** Stoppen darf jede Person der Firma, wieder einschalten nur die Administration. */
export async function pauseSender(actor: Actor, raw: unknown) {
  const { paused } = z.object({ paused: z.boolean() }).strict().parse(raw);
  if (!paused) assertAdmin(actor);
  const { count } = await db.mailSender.updateMany({ where: { organizationId: orgId() }, data: { paused } });
  if (!count) throw new PolicyError("Es ist kein Absender eingerichtet.", 404);
  await log(actor.id, paused ? "MAIL_STOPPED" : "MAIL_RESUMED");
  return { ok: true };
}
export async function removeSender(actor: Actor) {
  assertAdmin(actor);
  await db.mailSender.deleteMany({ where: { organizationId: orgId() } });
  await log(actor.id, "MAIL_SENDER_REMOVED");
  return { ok: true };
}
export async function testMailbox() {
  if (!isolatedTestEnvironment()) throw new PolicyError("Nicht gefunden.", 404);
  return {
    mails: await db.accountMail.findMany({
      where: { status: "SIMULATED" },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, recipient: true, subject: true, body: true, createdAt: true },
    }),
  };
}

// ---- Abmelden ----

const purpose = "unsubscribe";
export const unsubscribeLink = (email: string) =>
  `${appOrigin()}/abmelden?t=${encodeURIComponent(sealSecret(JSON.stringify([orgId(), email]), purpose))}`;
/** Firma und Adresse stehen verschlüsselt im Link; ändern oder erraten lässt er sich nicht. */
function readUnsubscribe(token: string): [string, string] {
  try {
    return z.tuple([z.string(), address]).parse(JSON.parse(openSecret(token, purpose)));
  } catch {
    throw new PolicyError("Dieser Abmeldelink ist ungültig.", 404);
  }
}
export async function unsubscribe(token: string) {
  const [organizationId, email] = readUnsubscribe(token);
  // Also for a suspended company or an ended plan: opting out always works.
  const tenant = await loadTenant(organizationId, true);
  if (!tenant) throw new PolicyError("Dieser Abmeldelink ist ungültig.", 404);
  return runAsTenant(tenant, async () => {
    const admin = await db.user.findFirstOrThrow({
      where: { role: { in: ["ORG_ADMIN", "PLATFORM_ADMIN"] }, active: true },
      orderBy: { createdAt: "asc" },
    });
    await suppress(admin.id, email, "Abmeldung über den Link in der Mail");
    return { company: tenant.name };
  });
}
