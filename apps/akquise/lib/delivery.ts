import { orgId, productionDeliveryKey, suppressionKey } from "./tenancy/context";
import type { Prisma } from "@prisma/client";
import { greetingHasFirstName } from "./salutation";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { allowedAccount } from "./config.mjs";
import { messageDomain, readMailConfig } from "./tenancy/mail";
import { assertSenderActive } from "./tenancy/sender";
import {
  PolicyError,
  verifiedContact,
  legalAllowed,
  messageHash,
} from "./policy";
import { smtpSender, type SmtpSender } from "./mail";
import { assertNoraMailText } from "./generation";
import { audit } from "./workflow";
import { insideMailWindow, mailDayStart, mailGapElapsed } from "./mail-clock";
type Tx = Prisma.TransactionClient;
async function locks(tx: Tx, contactId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('delivery-global'))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"contact:" + contactId}))`;
}
export async function checked(
  tx: Tx,
  userId: string,
  draftId: string,
  version: number,
) {
  const user = await tx.user.findFirst({ where: { id: userId, active: true } });
  if (!user || !allowedAccount(user))
    throw new PolicyError("Keine Berechtigung.", 403);
  const d = await tx.draft.findUniqueOrThrow({
    where: { id: draftId },
    include: { contact: true },
  });
  const v = await tx.draftVersion.findUniqueOrThrow({
    where: { draftId_version: { draftId, version } },
  });
  if (
    d.version !== version ||
    v.contactRevision !== d.contact.revision ||
    v.recipient !== d.contact.email ||
    v.hash !== messageHash(v.recipient, v.subject, v.body)
  )
    throw new PolicyError("Kontakt oder Nachrichtenversion geändert.", 409);
  assertNoraMailText(v.body);
  if (greetingHasFirstName(v.body, d.contact.firstName))
    throw new PolicyError(
      "Die Anrede enthält den Vornamen. Bitte «Guten Tag Herr/Frau Nachname» verwenden.",
    );
  verifiedContact(d.contact);
  if (await tx.suppression.findUnique({ where: suppressionKey(v.recipient) }))
    throw new PolicyError("Adresse auf Sperrliste.");
  const approval = await tx.approval.findFirst({
    where: { draftId, version, hash: v.hash, status: "APPROVED" },
    include: { user: true },
  });
  if (!approval?.user.active || !allowedAccount(approval.user))
    throw new PolicyError("Freigabe der exakten Version fehlt.");
  const legal = await tx.legalReview.findFirst({
    where: { contactId: d.contactId },
    orderBy: { createdAt: "desc" },
  });
  legalAllowed(legal, d.contact.revision, d.contact.publicAuthority);
  return { d, v };
}
// A durable SENDING claim is committed BEFORE network I/O. Crashes never cause automatic retry.
// During dispatch the contact lock prevents content, approval or suppression changes racing the send.
export async function dispatchApproved(
  userId: string,
  draftId: string,
  version: number,
  sender: SmtpSender = smtpSender,
  queueId?: string,
) {
  const config = readMailConfig();
  if (!config.smtpAllowed)
    throw new PolicyError("Externer E-Mail-Versand ist deaktiviert.", 403);
  const mode = config.mode === "test" ? "TEST" : "PRODUCTION";
  const initial = await db.draft.findUniqueOrThrow({ where: { id: draftId } });
  const claim = await db.$transaction(
    async (tx) => {
      await locks(tx, initial.contactId);
      await assertSenderActive(tx);
      const now = new Date();
      let schedule;
      if (queueId) {
        schedule = await tx.mailSchedule.findUniqueOrThrow({
          where: { id: orgId() },
        });
        const item = await tx.mailQueueItem.findUniqueOrThrow({
          where: { id: queueId },
        });
        const explicit = item.sendAfter != null;
        if (explicit && item.sendAfter!.getTime() > now.getTime())
          throw new PolicyError(
            "Geplanter Zeitpunkt ist noch nicht erreicht.",
            409,
          );
        // Planned mails also respect the business window: leftovers after the
        // daily limit continue the next working morning, never at midnight.
        if (
          (!explicit && !schedule.enabled) ||
          !insideMailWindow(schedule, now) ||
          mode !== "PRODUCTION" ||
          item.status !== "QUEUED" ||
          item.draftId !== draftId ||
          item.version !== version ||
          item.userId !== userId ||
          !mailGapElapsed(schedule, now)
        )
          throw new PolicyError(
            "Zeitplan pausiert, ausserhalb Versandzeit oder bereits bearbeitet.",
            409,
          );
        const actorId = explicit ? item.userId : schedule.activatedBy;
        const activator = actorId
          ? await tx.user.findUnique({ where: { id: actorId } })
          : null;
        if (!activator?.active || !allowedAccount(activator))
          throw new PolicyError(
            explicit
              ? "Auftraggeber ist nicht mehr berechtigt."
              : "Aktivierung durch berechtigte Person fehlt.",
            403,
          );
      }
      const { v } = await checked(tx, userId, draftId, version);
      if (queueId) {
        const item = await tx.mailQueueItem.findUniqueOrThrow({
          where: { id: queueId },
        });
        if (item.hash !== v.hash)
          throw new PolicyError("Eingeplante Nachricht geändert.", 409);
      }
      const key =
        mode === "TEST"
          ? `test:${draftId}:${version}`
          : productionDeliveryKey(v.recipient);
      const prior = await tx.delivery.findUnique({
        where: { idempotencyKey: key },
      });
      if (prior) {
        if (queueId)
          await tx.mailQueueItem.update({
            where: { id: queueId },
            data: {
              status: "SKIPPED",
              error: "Bereits verarbeitet; kein erneuter Versand.",
              deliveryId: prior.id,
            },
          });
        return { delivery: prior, reused: true };
      }
      if (
        mode === "PRODUCTION" &&
        (await tx.delivery.findFirst({
          where: {
            recipient: v.recipient,
            status: {
              in: ["SENT", "REPLIED", "SEND_READY", "SENDING", "UNKNOWN"],
            },
            mode: { in: ["LOCAL", "PRODUCTION"] },
          },
        }))
      )
        throw new PolicyError("Doppelversand blockiert.", 409);
      const since = mailDayStart(now);
      if (
        (await tx.delivery.count({
          where: { mode, createdAt: { gte: since } },
        })) >=
        Math.min(config.dailyLimit, schedule?.dailyLimit ?? config.dailyLimit)
      )
        throw new PolicyError("Tageslimit erreicht.");
      const delivery = await tx.delivery.create({
        data: {
          draftId,
          version,
          recipient: v.recipient,
          hash: v.hash,
          status: "SENDING",
          mode,
          envelopeRecipients:
            mode === "TEST" ? config.testRecipients : [v.recipient],
          messageId: `<${randomUUID()}@${messageDomain()}>`,
          idempotencyKey: key,
        },
      });
      if (queueId) {
        await tx.mailQueueItem.update({
          where: { id: queueId },
          data: { status: "SENDING", deliveryId: delivery.id },
        });
        await tx.mailSchedule.update({
          where: { id: orgId() },
          data: { lastClaimAt: now },
        });
      }
      if (!queueId && mode === "PRODUCTION") {
        // Explicit send-now claims the matching queue entry before SMTP as well.
        // A concurrent worker must not treat it as still waiting.
        await tx.mailQueueItem.updateMany({
          where: { draftId, version, status: "QUEUED" },
          data: { status: "SENDING", deliveryId: delivery.id },
        });
        // A manual send counts toward the automated schedule's spacing as well.
        // Without this, the worker can send the next recipient immediately.
        await tx.mailSchedule.updateMany({
          where: { id: orgId(), enabled: true },
          data: { lastClaimAt: now },
        });
      }
      await audit(tx, userId, "DELIVERY_CLAIMED", delivery.id, {
        mode,
        version,
        hash: v.hash,
      });
      return { delivery, reused: false };
    },
    { timeout: 35000 },
  );
  if (claim.reused) return claim;
  try {
    return await db.$transaction(
      async (tx) => {
        await locks(tx, initial.contactId);
        const currentConfig = readMailConfig();
        if (!currentConfig.smtpAllowed || currentConfig.mode !== config.mode)
          throw new PolicyError("Versandkonfiguration geändert.");
        if (queueId) {
          const schedule = await tx.mailSchedule.findUniqueOrThrow({
            where: { id: orgId() },
          });
          const item = await tx.mailQueueItem.findUniqueOrThrow({
            where: { id: queueId },
          });
          const explicit = item.sendAfter != null;
          if (!explicit && (!schedule.enabled || !insideMailWindow(schedule)))
            throw new PolicyError("Automatik pausiert.");
          const actorId = explicit ? item.userId : schedule.activatedBy;
          const activator = actorId
            ? await tx.user.findUnique({ where: { id: actorId } })
            : null;
          if (!activator?.active || !allowedAccount(activator))
            throw new PolicyError("Aktivierung ungültig.");
        }
        const { d, v } = await checked(tx, userId, draftId, version);
        let status: "SENT" | "TEST_SENT" | "FAILED" | "UNKNOWN",
          error: string | null = null;
        try {
          const result = await sender({
            ...v,
            messageId: claim.delivery.messageId,
            envelopeRecipients: claim.delivery.envelopeRecipients,
            test: mode === "TEST",
          });
          if (
            result.accepted.length ===
              claim.delivery.envelopeRecipients.length &&
            result.rejected.length === 0
          )
            status = mode === "TEST" ? "TEST_SENT" : "SENT";
          else {
            status = result.accepted.length ? "UNKNOWN" : "FAILED";
            error = result.accepted.length
              ? "PARTIAL_ACCEPTANCE_NO_RETRY"
              : "RECIPIENT_REJECTED_NO_RETRY";
          }
        } catch {
          status = "UNKNOWN";
          error = "SMTP_RESULT_UNCERTAIN_NO_RETRY";
        }
        const delivery = await tx.delivery.update({
          where: { id: claim.delivery.id },
          data: { status, error, completedAt: new Date() },
        });
        if (queueId) {
          await tx.mailQueueItem.update({
            where: { id: queueId },
            data: { status, error },
          });
          if (status === "UNKNOWN")
            await tx.mailSchedule.update({
              where: { id: orgId() },
              data: {
                enabled: false,
                pauseReason:
                  "Versandfehler: Versandhistorie prüfen. Keine automatische Wiederholung.",
                revision: { increment: 1 },
              },
            });
        }
        if (!queueId && mode === "PRODUCTION") {
          // A queued mail can also be sent explicitly now. Reflect that result
          // immediately; the recipient idempotency claim still prevents races.
          const updated = await tx.mailQueueItem.updateMany({
            where: {
              draftId,
              version,
              deliveryId: delivery.id,
              status: "SENDING",
            },
            data: { status, error },
          });
          if (updated.count && status === "UNKNOWN") {
            await tx.mailSchedule.update({
              where: { id: orgId() },
              data: {
                enabled: false,
                pauseReason:
                  "Versandfehler: Versandhistorie prüfen. Keine automatische Wiederholung.",
                revision: { increment: 1 },
              },
            });
          }
        }
        if (mode === "PRODUCTION")
          await tx.contact.update({
            where: { id: d.contactId },
            data: { status: status === "SENT" ? "SENT" : "FAILED" },
          });
        await audit(tx, userId, "DELIVERY_" + status, delivery.id, {
          mode,
          messageId: delivery.messageId,
          error,
        });
        return { delivery, reused: false };
      },
      { timeout: 35000 },
    );
  } catch {
    // Preflight failure or transaction failure: preserve claim, conservatively block further attempts.
    const delivery = await db.delivery.update({
      where: { id: claim.delivery.id },
      data: {
        status: "UNKNOWN",
        error: "DISPATCH_INTERRUPTED_NO_RETRY",
        completedAt: new Date(),
      },
    });
    if (queueId)
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('delivery-global'))`;
        await tx.mailQueueItem.update({
          where: { id: queueId },
          data: {
            status: "UNKNOWN",
            error:
              "Versand unterbrochen. Manuell abgleichen; keine Wiederholung.",
          },
        });
        await tx.mailSchedule.update({
          where: { id: orgId() },
          data: {
            enabled: false,
            pauseReason: "Unklarer Versandstatus. Versandhistorie prüfen.",
            revision: { increment: 1 },
          },
        });
      });
    if (!queueId && mode === "PRODUCTION") {
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('delivery-global'))`;
        const updated = await tx.mailQueueItem.updateMany({
          where: { deliveryId: delivery.id, status: "SENDING" },
          data: {
            status: "UNKNOWN",
            error:
              "Versand unterbrochen. Manuell abgleichen; keine Wiederholung.",
          },
        });
        if (updated.count)
          await tx.mailSchedule.update({
            where: { id: orgId() },
            data: {
              enabled: false,
              pauseReason: "Unklarer Versandstatus. Versandhistorie prüfen.",
              revision: { increment: 1 },
            },
          });
      });
    }
    await audit(db, userId, "DELIVERY_UNKNOWN", delivery.id, {
      reason: "Interrupted; manual reconciliation required",
    });
    return { delivery, reused: false };
  }
}
