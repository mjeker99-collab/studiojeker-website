import { orgId, productionDeliveryKey } from "./tenancy/context";
import { z } from "zod";
import { db } from "./db";
import { allowedAccount } from "./config.mjs";
import { readMailConfig } from "./tenancy/mail";
import { PolicyError } from "./policy";
import { audit } from "./workflow";
import { checked, dispatchApproved } from "./delivery";
import {
  estimateMailFinish,
  formatZurich,
  insideMailWindow,
  localMailTime,
  mailDayStart,
  mailGapElapsed,
  mailGapRange,
  nextMailSlot,
} from "./mail-clock";
import type { SmtpSender } from "./mail";

export const scheduleInput = z
  .object({
    revision: z.number().int().positive(),
    enabled: z.boolean(),
    dailyLimit: z.number().int().min(1).max(500),
    weekdaysOnly: z.boolean(),
    startHour: z.number().int().min(0).max(23),
    endHour: z.number().int().min(1).max(24),
    intervalMinutes: z.number().int().min(1).max(120),
    confirmDispatch: z.boolean(),
  })
  .strict()
  .refine(
    (v) => v.startHour < v.endHour,
    "Endzeit muss nach Startzeit liegen.",
  );
export function mailWindowLabel(schedule: {
  weekdaysOnly: boolean;
  startHour: number;
  endHour: number;
}) {
  const hh = (h: number) => String(h).padStart(2, "0");
  return `${schedule.weekdaysOnly ? "Mo–Fr " : "täglich "}${hh(schedule.startHour)}–${hh(schedule.endHour)} Uhr`;
}
// Step 4 preview: how the selected mails will be spread out.
export async function mailPacePreview(count: number, start: Date) {
  const outlook = await explicitDispatchOutlook();
  const schedule = await ensureSchedule();
  const begin = new Date(Math.max(start.getTime(), outlook.next.getTime()));
  const first = nextMailSlot(schedule, false, begin) ?? begin;
  const estimate = estimateMailFinish(
    count,
    schedule,
    outlook.limit,
    localMailTime(first).date === localMailTime().date ? outlook.todayCount : 0,
    first,
  );
  return {
    gapMin: outlook.gapMin,
    gapMax: outlook.gapMax,
    windowLabel: outlook.windowLabel,
    limit: outlook.limit,
    first: first.toISOString(),
    finish: estimate?.finish.toISOString() ?? null,
    days: estimate?.days ?? null,
    production: outlook.production,
    sendingEnabled: outlook.sendingEnabled,
  };
}
async function ensureSchedule() {
  // ON CONFLICT DO NOTHING also handles simultaneous first browser/worker requests.
  await db.mailSchedule.createMany({
    data: [{ id: orgId() }],
    skipDuplicates: true,
  });
  return db.mailSchedule.findUniqueOrThrow({ where: { id: orgId() } });
}
export async function mailScheduleState() {
  const schedule = await ensureSchedule();
  const config = readMailConfig();
  const [items, todayCount, counts, todaySent] = await Promise.all([
    db.mailQueueItem.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
    db.delivery.count({
      where: { mode: "PRODUCTION", createdAt: { gte: mailDayStart() } },
    }),
    db.mailQueueItem.groupBy({ by: ["status"], _count: true }),
    db.delivery.count({
      where: {
        mode: "PRODUCTION",
        status: { in: ["SENT", "REPLIED"] },
        completedAt: { gte: mailDayStart() },
      },
    }),
  ]);
  return {
    schedule,
    workerHealthy: Boolean(
      schedule.heartbeatAt &&
      Date.now() - schedule.heartbeatAt.getTime() <= 180000,
    ),
    items,
    todayCount,
    todaySent,
    counts,
    serverLimit: config.dailyLimit,
    productionReady: config.smtpAllowed && config.mode === "production",
  };
}
export async function mailScheduleMutation(
  userId: string,
  action: string,
  body: unknown,
) {
  await ensureSchedule();
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('delivery-global'))`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user?.active || !allowedAccount(user))
        throw new PolicyError("Keine Berechtigung.", 403);
      const schedule = await tx.mailSchedule.findUniqueOrThrow({
        where: { id: orgId() },
      });
      if (action === "start" || action === "check-start") {
        z.object({ confirmDispatch: z.literal(true) })
          .strict()
          .parse(body);
        const config = readMailConfig();
        if (!config.smtpAllowed || config.mode !== "production")
          throw new PolicyError("Produktionsversand ist nicht eingerichtet.");
        if (
          await tx.mailQueueItem.count({
            where: { status: { in: ["SENDING", "UNKNOWN"] } },
          })
        )
          throw new PolicyError(
            "Ein Versand läuft oder ist unklar. Versandverlauf prüfen; keine erneute Freigabe nötig.",
            409,
          );
        if (action === "start") {
          await tx.mailSchedule.update({
            where: { id: schedule.id },
            data: {
              enabled: true,
              activatedBy: userId,
              pauseReason: null,
              revision: { increment: 1 },
            },
          });
          await audit(tx, userId, "MAIL_QUEUE_STARTED", schedule.id, {});
        }
        return { ok: true };
      }
      if (action === "pause") {
        await tx.mailSchedule.update({
          where: { id: schedule.id },
          data: {
            enabled: false,
            pauseReason: "Manuell pausiert",
            revision: { increment: 1 },
          },
        });
        await audit(tx, userId, "MAIL_SCHEDULE_PAUSED", schedule.id, {});
        return { ok: true };
      }
      if (action === "settings") {
        const { revision, confirmDispatch, ...data } =
          scheduleInput.parse(body);
        if (revision !== schedule.revision)
          throw new PolicyError("Zeitplan wurde geändert. Neu laden.", 409);
        const config = readMailConfig();
        if (
          data.enabled &&
          (!confirmDispatch ||
            !config.smtpAllowed ||
            config.mode !== "production")
        )
          throw new PolicyError(
            "Produktionsversand konfigurieren und automatischen Versand ausdrücklich bestätigen.",
          );
        if (data.enabled && data.dailyLimit > config.dailyLimit)
          throw new PolicyError(
            `Serverlimit beträgt ${config.dailyLimit}. DAILY_SEND_LIMIT zuerst anpassen.`,
          );
        if (
          data.enabled &&
          (await tx.mailQueueItem.count({
            where: { status: { in: ["SENDING", "UNKNOWN"] } },
          }))
        )
          throw new PolicyError(
            "Unklare Versandvorgänge zuerst manuell abgleichen.",
          );
        await tx.mailSchedule.update({
          where: { id: schedule.id },
          data: {
            ...data,
            activatedBy: data.enabled ? userId : schedule.activatedBy,
            pauseReason: null,
            revision: { increment: 1 },
          },
        });
        await audit(tx, userId, "MAIL_SCHEDULE_UPDATED", schedule.id, data);
        return { ok: true };
      }
      if (action === "enqueue") {
        const {
          items,
          confirmDispatch,
          sendAfter: sendAfterRaw,
        } = z
          .object({
            items: z
              .array(
                z
                  .object({
                    draftId: z.string(),
                    version: z.number().int().positive(),
                  })
                  .strict(),
              )
              .min(1)
              .max(200),
            confirmDispatch: z.literal(true),
            sendAfter: z.string().datetime().optional(),
          })
          .strict()
          .parse(body);
        const sendAfter = sendAfterRaw ? new Date(sendAfterRaw) : null;
        if (
          sendAfter &&
          (Number.isNaN(sendAfter.getTime()) ||
            sendAfter.getTime() + 60000 <= Date.now())
        )
          throw new PolicyError("Der Zeitpunkt liegt in der Vergangenheit.");
        const results: { draftId: string; ok: boolean; reason?: string }[] = [];
        for (const item of items) {
          try {
            const draft = await tx.draft.findUnique({
              where: { id: item.draftId },
            });
            if (!draft) throw new PolicyError("Entwurf wurde entfernt.", 409);
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"contact:" + draft.contactId}))`;
            const { v } = await checked(tx, userId, item.draftId, item.version);
            if (
              await tx.delivery.findUnique({
                where: { idempotencyKey: productionDeliveryKey(v.recipient) },
              })
            )
              throw new PolicyError("Bereits verarbeitet.");
            const existing = await tx.mailQueueItem.findUnique({
              where: { draftId_version: item },
            });
            if (existing?.status === "QUEUED" && existing.hash === v.hash) {
              if (
                sendAfter &&
                existing.sendAfter?.getTime() !== sendAfter.getTime()
              ) {
                await tx.mailQueueItem.update({
                  where: { id: existing.id },
                  data: { sendAfter },
                });
              }
              results.push({ draftId: item.draftId, ok: true });
              continue;
            }
            if (existing && !["CANCELLED", "BLOCKED"].includes(existing.status))
              throw new PolicyError("Bereits eingeplant oder verarbeitet.");
            if (existing?.deliveryId)
              throw new PolicyError("Versandversuch bereits vorhanden.");
            const data = {
              ...item,
              hash: v.hash,
              recipient: v.recipient,
              subject: v.subject,
              userId,
              status: "QUEUED",
              error: null,
              ...(sendAfter ? { sendAfter } : {}),
            };
            await tx.mailQueueItem.upsert({
              where: { draftId_version: item },
              create: data,
              update: data,
            });
            results.push({ draftId: item.draftId, ok: true });
          } catch (e) {
            if (!(e instanceof PolicyError)) throw e;
            results.push({
              draftId: item.draftId,
              ok: false,
              reason: e.message,
            });
          }
        }
        await audit(tx, userId, "MAIL_QUEUE_SELECTED", schedule.id, {
          results,
          confirmDispatch,
        });
        return { results };
      }
      if (action === "cancel-all") {
        z.object({}).strict().parse(body);
        // Notstopp: alle noch nicht begonnenen Mails aus der Warteschlange nehmen.
        // Die Entwürfe bleiben erhalten und können neu eingeplant werden.
        const result = await tx.mailQueueItem.updateMany({
          where: { status: "QUEUED" },
          data: { status: "CANCELLED" },
        });
        await audit(tx, userId, "MAIL_QUEUE_CANCELLED_ALL", "queue", {
          count: result.count,
        });
        return { ok: true, cancelled: result.count };
      }
      if (action === "cancel") {
        const { id } = z.object({ id: z.string() }).strict().parse(body);
        const result = await tx.mailQueueItem.updateMany({
          where: { id, status: { in: ["QUEUED", "BLOCKED"] } },
          data: { status: "CANCELLED" },
        });
        if (!result.count)
          throw new PolicyError(
            "Versand bereits begonnen oder abgeschlossen.",
            409,
          );
        await audit(tx, userId, "MAIL_QUEUE_CANCELLED", id, {});
        return { ok: true };
      }
      if (action === "resolve") {
        const { id, rationale } = z
          .object({
            id: z.string(),
            rationale: z.string().trim().min(15).max(2000),
          })
          .strict()
          .parse(body);
        const item = await tx.mailQueueItem.findUniqueOrThrow({
          where: { id },
        });
        if (item.status !== "UNKNOWN")
          throw new PolicyError(
            "Nur unklare Versandvorgänge können abgeglichen werden.",
          );
        await tx.mailQueueItem.update({
          where: { id },
          data: {
            status: "CLOSED",
            error: `Manuell abgeglichen: ${rationale}`,
          },
        });
        // Delivery idempotency remains intact, regardless of the reconciliation outcome.
        await audit(tx, userId, "MAIL_QUEUE_RECONCILED_NO_RETRY", id, {
          rationale,
          deliveryId: item.deliveryId,
        });
        return { ok: true };
      }
      throw new PolicyError("Unbekannte Aktion.", 404);
    },
    { timeout: 35000 },
  );
}

export async function explicitDispatchOutlook(now = new Date()) {
  const schedule = await ensureSchedule();
  const config = readMailConfig();
  const limit = Math.min(schedule.dailyLimit, config.dailyLimit);
  const todayCount = await db.delivery.count({
    where: { mode: "PRODUCTION", createdAt: { gte: mailDayStart(now) } },
  });
  const capped = todayCount >= limit;
  const next = nextMailSlot(schedule, capped, now) ?? now;
  const gap = mailGapRange(schedule.intervalMinutes);
  return {
    next,
    capped,
    limit,
    todayCount,
    intervalMinutes: schedule.intervalMinutes,
    gapMin: gap.min,
    gapMax: gap.max,
    windowLabel: mailWindowLabel(schedule),
    production: config.smtpAllowed && config.mode === "production",
    // False while ENABLE_EMAIL_SENDING / SMTP confirmation is off: nothing can leave.
    sendingEnabled: config.smtpAllowed,
  };
}
export function explicitPlanMessage(input: {
  queued: number;
  started: number;
  failed: number;
  mode: "immediate" | "scheduled";
  when: Date | null;
  outlook: Awaited<ReturnType<typeof explicitDispatchOutlook>>;
}) {
  const when = input.when ? formatZurich(input.when) : "";
  if (!input.outlook.production)
    return `${input.queued} Mails sind eingeplant. Der Produktionsversand ist nicht aktiv, deshalb wurde nichts zugestellt. Sobald der Versand eingeschaltet wird, gehen diese Mails ohne weitere Rückfrage hinaus. Im Versandverlauf kannst du sie vorher aus der Warteschlange entfernen.`;
  if (input.mode === "scheduled" && when)
    return input.outlook.capped
      ? `${input.queued} Mails sind für ${when} Uhr (Europe/Zurich) gespeichert. Das Tageslimit von ${input.outlook.limit} ist erreicht. Nächster Versand frühestens ${formatZurich(input.outlook.next)} Uhr.`
      : `${input.queued} Mails sind für ${when} Uhr (Europe/Zurich) eingeplant. Sie gehen einzeln hinaus, im wechselnden Abstand von ${input.outlook.gapMin}–${input.outlook.gapMax} Minuten, nur ${input.outlook.windowLabel} und höchstens ${input.outlook.limit} pro Tag.`;
  if (input.outlook.capped)
    return `${input.queued} Mails warten in der Warteschlange. Das Tageslimit von ${input.outlook.limit} ist erreicht. Nächster Versand frühestens ${formatZurich(input.outlook.next)} Uhr (Europe/Zurich).`;
  if (input.started > 0)
    return `${input.started} ${input.started === 1 ? "Mail ist" : "Mails sind"} in den Versand gegangen. ${Math.max(input.queued - input.started, 0)} weitere folgen einzeln im Abstand von ${input.outlook.gapMin}–${input.outlook.gapMax} Minuten, nur ${input.outlook.windowLabel}. Nächste Mail frühestens ${formatZurich(input.outlook.next)} Uhr.`;
  return `${input.queued} Mails sind für den Versand eingeplant. Sie gehen einzeln im Abstand von ${input.outlook.gapMin}–${input.outlook.gapMax} Minuten hinaus, nur ${input.outlook.windowLabel}. Nächste Mail frühestens ${formatZurich(input.outlook.next)} Uhr.`;
}
// One item per tick. The durable claim + global delivery lock enforce spacing/limits
// even if multiple server instances tick concurrently. Never replay a claim.
export async function runMailSchedule(
  sender?: SmtpSender,
  scope: { explicitOnly?: boolean } = {},
) {
  await ensureSchedule();
  await db.mailSchedule.update({
    where: { id: orgId() },
    data: { heartbeatAt: new Date() },
  });
  const config = readMailConfig();
  const schedule = await db.mailSchedule.findUniqueOrThrow({
    where: { id: orgId() },
  });
  if (
    await db.mailQueueItem.count({
      where: {
        status: "SENDING",
        updatedAt: { lt: new Date(Date.now() - 120000) },
      },
    })
  ) {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('delivery-global'))`;
      const stale = await tx.mailQueueItem.findMany({
        where: {
          status: "SENDING",
          updatedAt: { lt: new Date(Date.now() - 120000) },
        },
      });
      if (!stale.length) return;
      await tx.delivery.updateMany({
        where: {
          id: {
            in: stale.flatMap((item) =>
              item.deliveryId ? [item.deliveryId] : [],
            ),
          },
          status: "SENDING",
        },
        data: {
          status: "UNKNOWN",
          error: "DISPATCH_INTERRUPTED_NO_RETRY",
          completedAt: new Date(),
        },
      });
      await tx.mailQueueItem.updateMany({
        where: {
          status: "SENDING",
          updatedAt: { lt: new Date(Date.now() - 120000) },
        },
        data: {
          status: "UNKNOWN",
          error:
            "Unterbrochener Versand. Manuell abgleichen; keine Wiederholung.",
        },
      });
      await tx.mailSchedule.update({
        where: { id: schedule.id },
        data: {
          enabled: false,
          pauseReason: "Unterbrochener Versand: Versandhistorie prüfen.",
          revision: { increment: 1 },
        },
      });
    });
    return;
  }
  if (!config.smtpAllowed || config.mode !== "production") return;
  const now = new Date();
  if (!insideMailWindow(schedule, now)) return;
  const legacyOpen = !scope.explicitOnly && schedule.enabled;
  const explicitDue = await db.mailQueueItem.count({
    where: { status: "QUEUED", sendAfter: { lte: now } },
  });
  if (!legacyOpen && !explicitDue) return;
  if (!mailGapElapsed(schedule, now)) return;
  const count = await db.delivery.count({
    where: { mode: "PRODUCTION", createdAt: { gte: mailDayStart() } },
  });
  if (count >= Math.min(schedule.dailyLimit, config.dailyLimit)) return;
  const item = await db.mailQueueItem.findFirst({
    where: legacyOpen
      ? {
          status: "QUEUED",
          OR: [{ sendAfter: null }, { sendAfter: { lte: now } }],
        }
      : { status: "QUEUED", sendAfter: { lte: now } },
    orderBy: [{ sendAfter: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  if (!item) return;
  try {
    await dispatchApproved(
      item.userId,
      item.draftId,
      item.version,
      sender,
      item.id,
    );
  } catch (e) {
    // A concurrent tick/pause or a just-reached quota is a defer, not a failed item.
    if (
      e instanceof PolicyError &&
      !/Zeitplan pausiert|Tageslimit/.test(e.message)
    ) {
      await db.mailQueueItem.updateMany({
        where: { id: item.id, status: "QUEUED" },
        data: { status: "BLOCKED", error: e.message },
      });
    } else if (!(e instanceof PolicyError)) throw e;
  }
}
