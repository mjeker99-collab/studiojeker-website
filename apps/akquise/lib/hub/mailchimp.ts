import { currentTenant, isOperator } from "../tenancy/context";
import { db } from "../db";
import { PolicyError } from "../policy";
import { audit } from "../workflow";
import { approvedContent, hubActor } from "./workflow";
import { newsletterHtml } from "./newsletter";
import { newsletterText } from "./newsletter-template";
import { validScheduleTime } from "./newsletter-flow";
import type { MailchimpErrorClass } from "./mailchimp-report";

type Audience = {
  id: string;
  name: string;
  campaign_defaults?: { from_name?: string; from_email?: string };
  stats?: { member_count?: number };
};

const SERVER_PREFIX = /^[a-z]{2,4}\d{1,3}$/;
export const MAILCHIMP_TIMEOUT_MS = 15_000;

export class MailchimpReadError extends PolicyError {
  constructor(
    message: string,
    public errorClass: MailchimpErrorClass,
    status = 502,
  ) {
    super(message, status);
  }
}

// The datacenter is the suffix Mailchimp appends to the API key, for this
// account `us17`. MAILCHIMP_SERVER_PREFIX may repeat that suffix and must
// never point the same key at another host. The key stays server-side.
export function mailchimpConfiguration():
  | { ok: true; serverPrefix: string; authorization: string }
  | { ok: false; errorClass: "not_configured" | "invalid_configuration" } {
  const operator = isOperator();
  const key = (operator
    ? process.env.MAILCHIMP_API_KEY
    : currentTenant()?.integrations.MAILCHIMP?.apiKey
  )?.trim() || "";
  if (!key) return { ok: false, errorClass: "not_configured" };
  const suffix = key.match(/-([a-z]{2,4}\d{1,3})$/i)?.[1]?.toLowerCase() || "";
  const explicit = (operator && process.env.MAILCHIMP_SERVER_PREFIX?.trim().toLowerCase()) || "";
  if (!SERVER_PREFIX.test(suffix) || (explicit && explicit !== suffix))
    return { ok: false, errorClass: "invalid_configuration" };
  return {
    ok: true,
    serverPrefix: suffix,
    authorization: `Basic ${Buffer.from(`studioone:${key}`).toString("base64")}`,
  };
}

function config() {
  const cfg = mailchimpConfiguration();
  if (!cfg.ok)
    throw new PolicyError("Mailchimp-API-Key auf dem Server fehlt oder ist ungültig.", 503);
  return cfg;
}

export function mailchimpEndpoint(serverPrefix: string, path: string) {
  return `https://${serverPrefix}.api.mailchimp.com/3.0${path}`;
}

function assertReadPath(path: string) {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("://") ||
    path.includes("..") ||
    /[\s\\]/.test(path)
  )
    throw new MailchimpReadError("Mailchimp-Anfrage ist nicht erlaubt.", "http", 403);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const cfg = config();
  let response: Response;
  try {
    response = await fetch(mailchimpEndpoint(cfg.serverPrefix, path), {
      ...init,
      headers: {
        Authorization: cfg.authorization,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(MAILCHIMP_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new PolicyError("Mailchimp ist derzeit nicht erreichbar.", 502);
  }
  if (!response.ok) {
    // Provider response may contain account details; never return it to clients.
    throw new PolicyError(
      response.status === 401 || response.status === 403
        ? "Mailchimp hat den API-Key abgelehnt."
        : `Mailchimp-Anfrage fehlgeschlagen (HTTP ${response.status}).`,
      502,
    );
  }
  return (await response.json()) as T;
}

function transportClass(error: unknown): "timeout" | "unreachable" {
  const name = error instanceof Error ? error.name : "";
  return name === "TimeoutError" || name === "AbortError" ? "timeout" : "unreachable";
}

/** GET only. Campaign transfer keeps its own write path and is not used here. */
export async function mailchimpGet<T>(path: string, attempt = 0): Promise<T> {
  assertReadPath(path);
  const cfg = mailchimpConfiguration();
  if (!cfg.ok)
    throw new MailchimpReadError(
      cfg.errorClass === "not_configured"
        ? "Mailchimp-API-Key auf dem Server fehlt oder ist ungültig."
        : "Mailchimp-Serverpräfix fehlt oder widerspricht dem API-Key.",
      cfg.errorClass,
      503,
    );
  let response: Response;
  try {
    response = await fetch(mailchimpEndpoint(cfg.serverPrefix, path), {
      method: "GET",
      headers: { Authorization: cfg.authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(MAILCHIMP_TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
  } catch (error) {
    const errorClass = transportClass(error);
    if (errorClass === "unreachable" && attempt < 1) return mailchimpGet<T>(path, attempt + 1);
    throw new MailchimpReadError(
      errorClass === "timeout"
        ? "Mailchimp hat nicht rechtzeitig geantwortet."
        : "Mailchimp ist derzeit nicht erreichbar.",
      errorClass,
    );
  }
  if (response.status === 429 && attempt < 1) {
    const header = Number(response.headers.get("retry-after"));
    const wait = Number.isFinite(header) && header >= 0 ? Math.min(header * 1000, 1000) : 250;
    await new Promise((resolve) => setTimeout(resolve, wait));
    return mailchimpGet<T>(path, attempt + 1);
  }
  if (!response.ok) {
    const errorClass =
      response.status === 401 || response.status === 403
        ? "auth"
        : response.status === 429
          ? "rate_limited"
          : "http";
    throw new MailchimpReadError(
      errorClass === "auth"
        ? "Mailchimp hat den API-Key abgelehnt."
        : `Mailchimp-Anfrage fehlgeschlagen (HTTP ${response.status}).`,
      errorClass,
    );
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new MailchimpReadError("Mailchimp-Antwort war ungültig.", "invalid_response");
  }
}

export async function mailchimpAudiences(actor: string) {
  await db.$transaction((tx) => hubActor(tx, actor));
  if (!mailchimpConfiguration().ok) return { connected: false, audiences: [] };
  const result = await mailchimpGet<{ lists?: Audience[] }>(
    "/lists?fields=lists.id,lists.name,lists.campaign_defaults,lists.stats.member_count&count=100",
  );
  return {
    connected: true,
    audiences: (result.lists ?? []).map(({ id, name, stats }) => ({
      id, name, members: typeof stats?.member_count === "number" ? stats.member_count : null,
    })),
  };
}

export async function transferNewsletter(actor: string, id: string, version: number, audienceId: string) {
  if (!/^[a-z0-9]{1,64}$/i.test(audienceId))
    throw new PolicyError("Ungültige Mailchimp-Audience.");
  config();
  const list = await request<Audience>(`/lists/${audienceId}`);
  if (!list.campaign_defaults?.from_email || !list.campaign_defaults.from_name)
    throw new PolicyError("Mailchimp-Audience benötigt einen Absendernamen und eine Absenderadresse.");
  // Reserve before the remote call so simultaneous clicks cannot create duplicates.
  const reservation = await db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"hub:" + id}))`;
    const { c, payload } = await approvedContent(tx, id, version);
    if (c.kind !== "NEWSLETTER") throw new PolicyError("Nur Newsletter können übertragen werden.");
    if (await tx.mailchimpTransfer.findUnique({ where: { contentId_version: { contentId: id, version } } }))
      throw new PolicyError("Diese Version wurde bereits nach Mailchimp übertragen oder befindet sich in Prüfung. Keine zweite Übertragung auslösen.", 409);
    const v = await tx.marketingVersion.findUniqueOrThrow({ where: { contentId_version: { contentId: id, version } } });
    const transfer = await tx.mailchimpTransfer.create({
      data: { contentId: id, version, hash: v.hash, audienceId, userId: actor },
    });
    await audit(tx, actor, "MAILCHIMP_TRANSFER_RESERVED", id, { version, transferId: transfer.id, audienceId });
    return { transfer, title: c.title, payload };
  });
  const { transfer, payload } = reservation;
  try {
    const campaign = await request<{ id: string; web_id?: number }>("/campaigns", {
      method: "POST",
      body: JSON.stringify({
        type: "regular",
        recipients: { list_id: audienceId },
        settings: {
          title: `${reservation.title} · StudioONE V${version}`,
          subject_line: payload.subject,
          preview_text: payload.preheader,
          from_name: list.campaign_defaults.from_name,
          reply_to: list.campaign_defaults.from_email,
        },
      }),
    });
    if (!campaign.id) throw new PolicyError("Mailchimp hat keine Kampagnen-ID zurückgegeben.", 502);
    await db.mailchimpTransfer.update({ where: { id: transfer.id }, data: { remoteId: campaign.id, webId: campaign.web_id ?? null } });
    await request(`/campaigns/${encodeURIComponent(campaign.id)}/content`, {
      method: "PUT",
      body: JSON.stringify({
        html: newsletterHtml(payload),
        plain_text: payload.newsletter ? newsletterText(payload.newsletter) : payload.body,
      }),
    });
    await db.$transaction(async (tx) => {
      await tx.mailchimpTransfer.update({ where: { id: transfer.id }, data: { status: "DRAFT" } });
      await audit(tx, actor, "MAILCHIMP_DRAFT_CREATED_NOT_SENT", id, { version, transferId: transfer.id, remoteId: campaign.id });
    });
    const { serverPrefix } = config();
    return { transferred: true, sent: false, campaignId: campaign.id,
      url: campaign.web_id ? `https://${serverPrefix}.admin.mailchimp.com/campaigns/show/?id=${campaign.web_id}` : null };
  } catch (error) {
    await db.$transaction(async (tx) => {
      await tx.mailchimpTransfer.update({ where: { id: transfer.id }, data: { status: "UNKNOWN" } });
      await audit(tx, actor, "MAILCHIMP_TRANSFER_UNKNOWN", id, { version, transferId: transfer.id });
    });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Sending (approved by Martin Jeker, 05.12.2026). Only a tested Mailchimp draft
// of the exact approved version can be sent or scheduled, after explicit
// confirmation of list and recipient count. MAILCHIMP_SENDING_ENABLED=true is
// required on the server; without it nothing can leave StudioONE.

export function mailchimpSendingEnabled() {
  // Approved for Studiojeker only; customer companies stay blocked.
  return isOperator() && process.env.MAILCHIMP_SENDING_ENABLED?.trim() === "true";
}

/** Remote write that reports the HTTP status instead of hiding it. Never returns provider text. */
async function action(path: string, body?: unknown): Promise<{ ok: boolean; status: number }> {
  const cfg = config();
  try {
    const response = await fetch(mailchimpEndpoint(cfg.serverPrefix, path), {
      method: "POST",
      headers: { Authorization: cfg.authorization, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(MAILCHIMP_TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
    return { ok: response.ok, status: response.status };
  } catch {
    // Timeout or network error: Mailchimp may or may not have acted.
    return { ok: false, status: 0 };
  }
}

async function sendable(actor: string, transferId: string) {
  return db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    const t = await tx.mailchimpTransfer.findUnique({ where: { id: transferId } });
    if (!t) throw new PolicyError("Mailchimp-Entwurf nicht gefunden.", 404);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"hub:" + t.contentId}))`;
    const { c } = await approvedContent(tx, t.contentId, t.version);
    if (c.kind !== "NEWSLETTER" || c.archivedAt) throw new PolicyError("Nur aktive Newsletter können versendet werden.", 409);
    const v = await tx.marketingVersion.findUniqueOrThrow({ where: { contentId_version: { contentId: t.contentId, version: t.version } } });
    if (v.hash !== t.hash) throw new PolicyError("Der Mailchimp-Entwurf entspricht nicht der geprüften Fassung.", 409);
    return t;
  });
}

export async function sendNewsletter(
  actor: string,
  transferId: string,
  input: { mode: "now" | "schedule"; scheduleTime?: string; confirmedRecipients: number },
) {
  if (!mailchimpSendingEnabled())
    throw new PolicyError("Newsletter-Versand ist auf dem Server ausgeschaltet. Bitte die Betreuung informieren.", 403);
  const t = await sendable(actor, transferId);
  if (t.status !== "DRAFT" || !t.remoteId) throw new PolicyError("Nur ein Mailchimp-Entwurf kann versendet werden.", 409);
  if (!t.testedAt) throw new PolicyError("Bitte zuerst eine Testmail an dich senden und kontrollieren.", 409);
  const when = input.mode === "schedule" ? validScheduleTime(input.scheduleTime || "") : null;
  if (input.mode === "schedule" && !when)
    throw new PolicyError("Bitte einen Zeitpunkt auf die Viertelstunde genau wählen, mindestens 15 Minuten in der Zukunft.");
  const list = await request<Audience>(`/lists/${encodeURIComponent(t.audienceId)}?fields=id,name,stats.member_count`);
  const members = list.stats?.member_count;
  if (typeof members !== "number" || members !== input.confirmedRecipients)
    throw new PolicyError("Die Anzahl Empfänger hat sich geändert. Bitte neu laden und erneut bestätigen.", 409);
  // Reserve first: a second click cannot trigger a second send.
  const reserved = await db.$transaction(async (tx) => {
    const updated = await tx.mailchimpTransfer.updateMany({ where: { id: t.id, status: "DRAFT" }, data: { status: "SENDING" } });
    if (updated.count !== 1) return false;
    await audit(tx, actor, input.mode === "now" ? "MAILCHIMP_SEND_REQUESTED" : "MAILCHIMP_SCHEDULE_REQUESTED", t.contentId, {
      version: t.version, transferId: t.id, recipients: members, list: list.name, scheduleTime: when?.toISOString() ?? null,
    });
    return true;
  });
  if (!reserved) throw new PolicyError("Dieser Newsletter wird bereits versendet.", 409);
  const path = `/campaigns/${encodeURIComponent(t.remoteId)}/actions/${input.mode === "now" ? "send" : "schedule"}`;
  const result = await action(path, when ? { schedule_time: when.toISOString() } : undefined);
  const outcome = result.ok
    ? input.mode === "now"
      ? { status: "SENT", sentAt: new Date(), scheduledFor: null }
      : { status: "SCHEDULED", sentAt: null, scheduledFor: when }
    : result.status >= 400 && result.status < 500
      ? { status: "DRAFT", sentAt: null, scheduledFor: null } // rejected: nothing was sent
      : { status: "UNKNOWN", sentAt: null, scheduledFor: null };
  await db.$transaction(async (tx) => {
    await tx.mailchimpTransfer.update({ where: { id: t.id }, data: outcome });
    await audit(tx, actor, result.ok
      ? input.mode === "now" ? "MAILCHIMP_SENT" : "MAILCHIMP_SCHEDULED"
      : outcome.status === "DRAFT" ? "MAILCHIMP_SEND_REJECTED" : "MAILCHIMP_SEND_UNKNOWN",
    t.contentId, { version: t.version, transferId: t.id, httpStatus: result.status });
  });
  if (!result.ok && outcome.status === "DRAFT")
    throw new PolicyError(input.mode === "schedule"
      ? "Mailchimp hat den geplanten Versand abgelehnt. Möglicherweise erlaubt das Mailchimp-Abo keinen geplanten Versand. Nichts wurde versendet."
      : "Mailchimp hat den Versand abgelehnt. Nichts wurde versendet. Bitte Kampagne in Mailchimp prüfen.", 502);
  if (!result.ok)
    throw new PolicyError("Mailchimp hat nicht geantwortet. Bitte in Mailchimp nachsehen, ob der Newsletter versendet wurde.", 502);
  return { status: outcome.status, recipients: members, scheduledFor: when?.toISOString() ?? null };
}

export async function unscheduleNewsletter(actor: string, transferId: string) {
  const t = await db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    return tx.mailchimpTransfer.findUnique({ where: { id: transferId } });
  });
  if (!t || t.status !== "SCHEDULED" || !t.remoteId) throw new PolicyError("Kein geplanter Versand gefunden.", 409);
  const result = await action(`/campaigns/${encodeURIComponent(t.remoteId)}/actions/unschedule`);
  if (!result.ok) throw new PolicyError("Mailchimp hat den Stopp nicht bestätigt. Bitte sofort in Mailchimp prüfen.", 502);
  await db.$transaction(async (tx) => {
    await tx.mailchimpTransfer.update({ where: { id: t.id }, data: { status: "DRAFT", scheduledFor: null } });
    await audit(tx, actor, "MAILCHIMP_UNSCHEDULED", t.contentId, { version: t.version, transferId: t.id });
  });
  return { status: "DRAFT" };
}

/** Reads the campaign status from Mailchimp: scheduled campaigns become «Versendet». */
export async function syncNewsletterSend(actor: string, transferId: string) {
  const t = await db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    return tx.mailchimpTransfer.findUnique({ where: { id: transferId } });
  });
  if (!t || !t.remoteId || !["SCHEDULED", "UNKNOWN", "SENDING"].includes(t.status)) return { status: t?.status ?? null };
  const campaign = await mailchimpGet<{ status?: string; send_time?: string }>(
    `/campaigns/${encodeURIComponent(t.remoteId)}?fields=status,send_time`,
  );
  const map: Record<string, string> = { sent: "SENT", sending: "SENT", schedule: "SCHEDULED", save: "DRAFT", paused: "DRAFT" };
  const status = map[campaign.status || ""];
  if (status && status !== t.status) {
    const sentAt = status === "SENT" ? new Date(campaign.send_time || Date.now()) : null;
    await db.$transaction(async (tx) => {
      await tx.mailchimpTransfer.update({ where: { id: t.id }, data: { status, sentAt, ...(status === "DRAFT" ? { scheduledFor: null } : {}) } });
      await audit(tx, actor, "MAILCHIMP_STATUS_SYNCED", t.contentId, { transferId: t.id, from: t.status, to: status });
    });
  }
  return { status: status || t.status };
}
