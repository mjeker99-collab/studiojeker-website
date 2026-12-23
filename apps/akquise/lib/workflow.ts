import { isOperator, orgId, suppressionKey } from "./tenancy/context";
import { mailImageAttachments } from "./mail-images";
import { Prisma, type PrismaClient } from "@prisma/client";
import { db } from "./db";
import { contactInput, type ContactInput } from "./import";
import {
  PolicyError,
  verifiedContact,
  legalAllowed,
  personKey,
  messageHash,
  normalizeEmail,
} from "./policy";
import { generateDraft, importedDraft, assertNoraMailText, noraSenderText } from "./generation";
import { renderLocalMessage } from "./mail";
import { replyInput } from "./contact-reply-input";
import { randomUUID } from "node:crypto";
import { allowedAccount } from "./config.mjs";
export type Tx = Prisma.TransactionClient;
export async function audit(
  tx: Tx,
  userId: string,
  action: string,
  entityId: string,
  detail: Prisma.InputJsonValue = {},
) {
  await tx.audit.create({ data: { userId, action, entityId, detail } });
}
async function actor(tx: Tx, userId: string) {
  const user = await tx.user.findFirst({ where: { id: userId, active: true } });
  if (!user || !allowedAccount(user))
    throw new PolicyError("Keine Berechtigung.", 403);
}
async function lock(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
// Use the same lock order as dispatch. Never remove delivery history or the
// recipient records that enforce duplicate-send protection.
export async function discardDrafts(
  userId: string,
  items: { id: string; version: number }[],
) {
  return db.$transaction(
    async (tx) => {
      await actor(tx, userId);
      await lock(tx, "delivery-global");
      const drafts = await tx.draft.findMany({
        where: { id: { in: items.map((i) => i.id) } },
      });
      for (const contactId of [
        ...new Set(drafts.map((d) => d.contactId)),
      ].sort())
        await lock(tx, "contact:" + contactId);
      const results = [];
      for (const item of items.filter(
        (v, i, a) => a.findIndex((x) => x.id === v.id) === i,
      )) {
        const draft = await tx.draft.findUnique({ where: { id: item.id } });
        if (!draft) {
          results.push({
            id: item.id,
            ok: true,
            message: "Bereits verworfen.",
          });
          continue;
        }
        const delivery = await tx.delivery.findFirst({
          where: { draftId: item.id },
        });
        const active = await tx.mailQueueItem.findFirst({
          where: {
            draftId: item.id,
            status: { in: ["SENDING", "SENT", "UNKNOWN"] },
          },
        });
        if (draft.version !== item.version || delivery || active) {
          results.push({
            id: item.id,
            ok: false,
            message:
              draft.version !== item.version
                ? "Entwurf wurde geändert. Auswahl neu laden."
                : "Versand oder Versandversuch vorhanden. Entwurf und Verlauf bleiben erhalten.",
          });
          continue;
        }
        await tx.mailQueueItem.updateMany({
          where: { draftId: item.id, status: "QUEUED" },
          data: {
            status: "CANCELLED",
            error: "Entwurf ausdrücklich verworfen.",
          },
        });
        await tx.approval.deleteMany({ where: { draftId: item.id } });
        await tx.draftVersion.deleteMany({ where: { draftId: item.id } });
        await tx.draft.delete({ where: { id: item.id } });
        await audit(tx, userId, "DRAFT_DISCARDED", item.id, {
          contactId: draft.contactId,
          version: draft.version,
        });
        results.push({
          id: item.id,
          ok: true,
          message: "Ungesendeten Entwurf verworfen. Kontakt bleibt erhalten.",
        });
      }
      return { results };
    },
    { timeout: 30000 },
  );
}
// Only unused contacts can be removed. Preserve all mail and suppression history.
export async function deleteUnusedContact(
  userId: string,
  id: string,
  revision: number,
) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "delivery-global");
    await lock(tx, "contact:" + id);
    const contact = await tx.contact.findFirst({
      where: { id, organizationId: orgId() },
    });
    if (!contact) throw new PolicyError("Kontakt nicht gefunden.", 404);
    if (contact.revision !== revision)
      throw new PolicyError("Kontakt wurde geändert. Bitte neu öffnen.", 409);
    const drafts = await tx.draft.findMany({
      where: { contactId: id },
      select: { id: true },
    });
    const draftIds = drafts.map((draft) => draft.id);
    const delivery = await tx.delivery.findFirst({
      where: { draftId: { in: draftIds } },
    });
    const active = await tx.mailQueueItem.findFirst({
      where: {
        draftId: { in: draftIds },
        status: { in: ["SENDING", "SENT", "UNKNOWN"] },
      },
    });
    const suppression = contact.email
      ? await tx.suppression.findUnique({
          where: suppressionKey(normalizeEmail(contact.email)),
        })
      : null;
    if (
      delivery ||
      active ||
      suppression ||
      contact.status === "SENT" ||
      contact.status === "REPLIED" ||
      contact.status === "DO_NOT_CONTACT" ||
      contact.replyOutcome
    )
      throw new PolicyError(
        `${delivery ? "Versandprotokoll vorhanden (" + delivery.status + ")." : active ? "Versand läuft oder ist noch unklar (" + active.status + ")." : suppression ? "Adresse steht auf der Versandsperrliste." : "Kontakt hat einen Versand- oder Antwortverlauf."} Bitte den Kontakt archivieren. Verlauf und Schutz vor Doppelversand bleiben erhalten.`,
        409,
      );
    await tx.mailQueueItem.updateMany({
      where: { draftId: { in: draftIds }, status: "QUEUED" },
      data: {
        status: "CANCELLED",
        error: "Kontakt samt ungesendeten Entwürfen ausdrücklich gelöscht.",
      },
    });
    await tx.approval.deleteMany({ where: { draftId: { in: draftIds } } });
    await tx.draftVersion.deleteMany({ where: { draftId: { in: draftIds } } });
    await tx.draft.deleteMany({ where: { id: { in: draftIds } } });
    await tx.legalReview.deleteMany({ where: { contactId: id } });
    await tx.contact.delete({ where: { id } });
    await audit(tx, userId, "UNUSED_CONTACT_DELETED", id, {
      revision,
      discardedDraftIds: draftIds,
    });
    return { ok: true };
  });
}
export async function archiveContact(
  userId: string,
  id: string,
  revision: number,
  archived: boolean,
) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "delivery-global");
    await lock(tx, "contact:" + id);
    const c = await tx.contact.findFirst({
      where: { id, organizationId: orgId() },
    });
    if (!c || c.revision !== revision)
      throw new PolicyError("Kontakt wurde geändert. Neu öffnen.", 409);
    const drafts = await tx.draft.findMany({
      where: { contactId: id },
      select: { id: true },
    });
    if (archived)
      await tx.mailQueueItem.updateMany({
        where: {
          draftId: { in: drafts.map((d) => d.id) },
          status: { in: ["QUEUED", "BLOCKED"] },
        },
        data: { status: "CANCELLED", error: "Kontakt archiviert." },
      });
    await invalidate(tx, id, userId);
    await tx.contact.update({
      where: { id },
      data: {
        archivedAt: archived ? new Date() : null,
        revision: { increment: 1 },
      },
    });
    await audit(
      tx,
      userId,
      archived ? "CONTACT_ARCHIVED" : "CONTACT_RESTORED",
      id,
      {},
    );
    return { ok: true };
  });
}
async function invalidate(tx: Tx, contactId: string, userId: string) {
  await tx.approval.updateMany({
    where: { contactId, status: { in: ["PENDING", "APPROVED"] } },
    data: { status: "INVALIDATED" },
  });
  await audit(tx, userId, "APPROVALS_INVALIDATED", contactId);
}
export async function saveContact(
  userId: string,
  raw: unknown,
  id?: string,
  expectedRevision?: number,
) {
  const input = contactInput.parse(raw);
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "contact:" + (id ?? input.email));
    const existing = id
      ? await tx.contact.findUniqueOrThrow({ where: { id } })
      : null;
    if (existing && existing.revision !== expectedRevision)
      throw new PolicyError("Kontakt wurde geändert. Neu laden.", 409);
    const data = {
      ...input,
      publicAuthority:
        input.publicAuthority || input.legalCategory === "PUBLIC_AUTHORITY",
      verifiedAt: input.verifiedAt ? new Date(input.verifiedAt) : null,
      personKey: personKey(input.firstName, input.lastName, input.organisation),
    };
    if (data.confidence === "VERIFIED")
      verifiedContact({ ...data, status: existing?.status ?? "NEW" });
    if (data.newsletterConsent && !data.newsletterEvidence.trim())
      throw new PolicyError(
        "Newsletter-Einwilligung braucht separaten Nachweis.",
      );
    const contact = existing
      ? await tx.contact.update({
          where: { id },
          data: {
            ...data,
            revision: { increment: 1 },
            status:
              existing.status === "DO_NOT_CONTACT"
                ? "DO_NOT_CONTACT"
                : existing.replyOutcome
                  ? "REPLIED"
                  : data.confidence === "VERIFIED"
                    ? "VERIFIED"
                    : "NEW",
          },
        })
      : await tx.contact.create({
          data: {
            ...data,
            status: data.confidence === "VERIFIED" ? "VERIFIED" : "NEW",
          },
        });
    if (existing) await invalidate(tx, contact.id, userId);
    await audit(
      tx,
      userId,
      existing ? "CONTACT_UPDATED" : "CONTACT_CREATED",
      contact.id,
      { revision: contact.revision },
    );
    return contact;
  });
}
export async function importContacts(userId: string, rows: ContactInput[], options: { dedupeEmails?: boolean } = {}) {
  return db.$transaction(
    async (tx) => {
      await actor(tx, userId);
      // A personKey is unique, but email is not: preserve existing contacts,
      // their manually edited drafts and approvals, and global suppressions.
      // Keep imports additive, idempotent and free of duplicate email recipients.
      const seenEmails = new Set<string>();
      let imported = 0;
      for (let offset = 0; offset < rows.length; offset += 250) {
        const batch = rows.slice(offset, offset + 250);
        const emailAddresses = [...new Set(batch.map((c) => normalizeEmail(c.email)).filter(Boolean))];
        const [present, blocked] = await Promise.all([
          tx.contact.findMany({
            where: { email: { in: emailAddresses } },
            select: { email: true },
          }),
          tx.suppression.findMany({
            where: { email: { in: emailAddresses } },
            select: { email: true },
          }),
        ]);
        const existingEmails = new Set(present.map((c) => normalizeEmail(c.email)));
        const suppressedEmails = new Set(blocked.map((s) => normalizeEmail(s.email)));
        const eligible = options.dedupeEmails ? batch.filter((c) => {
          const email = normalizeEmail(c.email);
          if (!email) return true; // Historical research-only contacts have no address.
          if (seenEmails.has(email) || existingEmails.has(email) || suppressedEmails.has(email))
            return false;
          seenEmails.add(email);
          return true;
        }) : batch;
        if (!eligible.length) continue;
        const created = await tx.contact.createMany({
          data: eligible.map((c) => ({
            ...c,
            publicAuthority:
              c.publicAuthority || c.legalCategory === "PUBLIC_AUTHORITY",
            verifiedAt: null,
            confidence: "UNCONFIRMED" as const,
            status: "NEW" as const,
            newsletterConsent: false,
            newsletterEvidence: "",
            personKey: personKey(c.firstName, c.lastName, c.organisation),
          })),
          skipDuplicates: true,
        });
        imported += created.count;
      }
      const result = {
        imported,
        duplicates: rows.length - imported,
      };
      await audit(tx, userId, "CONTACT_IMPORT", "import", result);
      return result;
    },
    { timeout: 90000 },
  );
}
export async function newDraft(
  userId: string,
  contactId: string,
  reuseCurrent = false,
) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "contact:" + contactId);
    const c = await tx.contact.findUnique({ where: { id: contactId } });
    if (!c) throw new PolicyError("Kontakt wurde entfernt.", 409);
    if (c.archivedAt) throw new PolicyError("Kontakt ist archiviert.");
    if (await tx.suppression.findUnique({ where: suppressionKey(c.email) }))
      throw new PolicyError("Adresse auf Sperrliste.");
    const generated = await generateDraft(c);
    if (reuseCurrent) {
      const drafts = await tx.draft.findMany({
        where: { contactId },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
        orderBy: { createdAt: "desc" },
      });
      const current = drafts.find((d) => {
        const v = d.versions[0];
        return (
          v?.contactRevision === c.revision &&
          v.version === d.version &&
          v.recipient === c.email &&
          v.hash === messageHash(v.recipient, v.subject, v.body)
        );
      });
      if (current) return current;
    }
    const draft = await tx.draft.create({ data: { contactId } });
    await tx.draftVersion.create({
      data: {
        draftId: draft.id,
        version: 1,
        recipient: c.email,
        ...generated,
        hash: messageHash(c.email, generated.subject, generated.body),
        contactRevision: c.revision,
        authorId: userId,
      },
    });
    await tx.contact.update({
      where: { id: contactId },
      data: { status: "DRAFT" },
    });
    await audit(tx, userId, "DRAFT_CREATED", draft.id, {
      version: 1,
      provider: importedDraft(c.notes) ? "imported-notes" : "local-template",
    });
    return draft;
  });
}
// Upgrade legacy sender introductions on review, retaining immutable history.
// Serialise with dispatch so an already claimed/sent message is never rewritten.
export async function correctNoraSender(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "delivery-global");
    const draft = await tx.draft.findUnique({ where: { id } });
    if (!draft) return;
    await lock(tx, "contact:" + draft.contactId);
    const current = await tx.draft.findUniqueOrThrow({
      where: { id },
      include: { versions: { orderBy: { version: "desc" }, take: 1 } },
    });
    const v = current.versions[0];
    if (!v) return;
    const body = noraSenderText(v.body);
    if (body === v.body) return;
    if (await tx.delivery.findFirst({ where: { draftId: id } })) return;
    const version = current.version + 1;
    await tx.draftVersion.create({ data: {
      draftId: id, version, recipient: v.recipient, subject: v.subject, body,
      hash: messageHash(v.recipient, v.subject, body),
      contactRevision: v.contactRevision, authorId: userId,
    } });
    await tx.draft.update({ where: { id }, data: { version } });
    await invalidate(tx, draft.contactId, userId);
    await tx.mailQueueItem.updateMany({
      where: { draftId: id, status: "QUEUED" },
      data: { status: "CANCELLED", error: "Absender auf Nora korrigiert. Neue Textversion bitte freigeben." },
    });
    await audit(tx, userId, "DRAFT_SENDER_CORRECTED", id, { version });
  });
}

export async function editDraft(
  userId: string,
  id: string,
  version: number,
  input: { recipient: string; subject: string; body: string },
) {
  await mailImageAttachments(input.body);
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    const d = await tx.draft.findUniqueOrThrow({ where: { id } });
    await lock(tx, "contact:" + d.contactId);
    const current = await tx.draft.findUniqueOrThrow({
      where: { id },
      include: { contact: true },
    });
    if (current.version !== version)
      throw new PolicyError("Entwurf wurde geändert. Neu laden.", 409);
    const recipient = normalizeEmail(input.recipient);
    if (recipient !== current.contact.email)
      throw new PolicyError(
        "Empfänger zuerst am Kontakt ändern und verifizieren.",
      );
    const next = version + 1;
    await tx.draftVersion.create({
      data: {
        draftId: id,
        version: next,
        ...input,
        recipient,
        hash: messageHash(recipient, input.subject, input.body),
        contactRevision: current.contact.revision,
        authorId: userId,
      },
    });
    await tx.draft.update({ where: { id }, data: { version: next } });
    await invalidate(tx, d.contactId, userId);
    await tx.contact.update({
      where: { id: d.contactId },
      data: { status: "DRAFT" },
    });
    await audit(tx, userId, "DRAFT_VERSION_CREATED", id, { version: next });
  });
}
export async function reviewDraft(
  userId: string,
  id: string,
  version: number,
  decision: "PENDING" | "APPROVED" | "REJECTED",
  read: boolean,
  batch?: {
    hash: string;
    contactRevision: number;
    legal?: { rationale: string; procurementReviewed: boolean };
  },
) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    const initial = await tx.draft.findUniqueOrThrow({ where: { id } });
    await lock(tx, "contact:" + initial.contactId);
    const d = await tx.draft.findUniqueOrThrow({
      where: { id },
      include: { contact: true },
    });
    if (d.version !== version)
      throw new PolicyError("Entwurf wurde geändert. Neu laden.", 409);
    const v = await tx.draftVersion.findUniqueOrThrow({
      where: { draftId_version: { draftId: id, version } },
    });
    if (batch) {
      if (decision !== "APPROVED" || !read)
        throw new PolicyError("Gemeinsame Prüfung bestätigen.");
      if (v.hash !== batch.hash || d.contact.revision !== batch.contactRevision)
        throw new PolicyError("Prüfvorschau veraltet. Neu laden.", 409);
      if (
        await tx.delivery.findFirst({
          where: {
            recipient: v.recipient,
            status: {
              in: ["SENT", "SENDING", "UNKNOWN", "SEND_READY", "REPLIED"],
            },
          },
        })
      )
        throw new PolicyError(
          "Bereits versandt oder Zustellung in Bearbeitung.",
        );
    }
    if (decision !== "REJECTED") {
      verifiedContact(d.contact);
      if (
        v.contactRevision !== d.contact.revision ||
        v.recipient !== d.contact.email
      )
        throw new PolicyError("Kontakt geändert. Entwurf neu speichern.");
      if (await tx.suppression.findUnique({ where: suppressionKey(v.recipient) }))
        throw new PolicyError("Adresse auf Sperrliste.");
    }
    if (decision === "APPROVED") {
      assertNoraMailText(v.body);
      if (v.hash !== messageHash(v.recipient, v.subject, v.body))
        throw new PolicyError(
          "Signatur geändert. Nachricht als neue Version speichern und erneut prüfen.",
          409,
        );
      if (!read) throw new PolicyError("Vollständiges Lesen bestätigen.");
      let legal = await tx.legalReview.findFirst({
        where: { contactId: d.contactId },
        orderBy: { createdAt: "desc" },
      });
      // Common evidence is an explicit human decision, committed atomically
      // with this exact message approval. Existing current reviews are retained.
      let needsLegal = false;
      try {
        legalAllowed(legal, d.contact.revision, d.contact.publicAuthority);
      } catch {
        needsLegal = true;
      }
      if (needsLegal && batch?.legal) {
        const evidence = batch.legal;
        if (
          evidence.rationale.trim().length < 15 ||
          evidence.rationale.length > 4000
        )
          throw new PolicyError("Begründung der Versandprüfung fehlt.");
        if (d.contact.publicAuthority && !evidence.procurementReviewed)
          throw new PolicyError("Beschaffungsrecht separat prüfen.");
        legal = await tx.legalReview.create({
          data: {
            contactId: d.contactId,
            contactRevision: d.contact.revision,
            allowed: true,
            rationale: evidence.rationale.trim(),
            procurementReviewed: evidence.procurementReviewed,
            userId,
          },
        });
        await invalidate(tx, d.contactId, userId);
        await audit(tx, userId, "LEGAL_REVIEW", d.contactId, {
          allowed: true,
          rationale: evidence.rationale.trim(),
          revision: d.contact.revision,
          procurementReviewed: evidence.procurementReviewed,
          source: "global-review",
        });
      }
      legalAllowed(legal, d.contact.revision, d.contact.publicAuthority);
    }
    await tx.approval.updateMany({
      where: { draftId: id, status: { in: ["PENDING", "APPROVED"] } },
      data: { status: "INVALIDATED" },
    });
    await tx.approval.create({
      data: {
        draftId: id,
        contactId: d.contactId,
        version,
        hash: v.hash,
        userId,
        status: decision,
      },
    });
    await tx.contact.update({
      where: { id: d.contactId },
      data: { status: decision === "PENDING" ? "IN_REVIEW" : decision },
    });
    await audit(tx, userId, "DRAFT_" + decision, id, {
      version,
      hash: v.hash,
      contactId: d.contactId,
    });
  });
}
export async function legalReview(
  userId: string,
  contactId: string,
  revision: number,
  allowed: boolean,
  rationale: string,
  procurementReviewed: boolean,
) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "contact:" + contactId);
    const c = await tx.contact.findUniqueOrThrow({ where: { id: contactId } });
    if (c.revision !== revision)
      throw new PolicyError("Kontakt geändert. Neu laden.", 409);
    if (allowed && c.publicAuthority && !procurementReviewed)
      throw new PolicyError("Beschaffungsrecht separat prüfen.");
    await tx.legalReview.create({
      data: {
        contactId,
        contactRevision: revision,
        allowed,
        rationale,
        procurementReviewed,
        userId,
      },
    });
    await invalidate(tx, contactId, userId);
    await audit(tx, userId, "LEGAL_REVIEW", contactId, {
      allowed,
      rationale,
      revision,
      procurementReviewed,
    });
  });
}
export async function suppress(userId: string, email: string, reason: string) {
  return db.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "delivery-global");
    const normalized = normalizeEmail(email);
    const contacts = await tx.contact.findMany({
      where: { email: normalized },
    });
    for (const c of contacts) {
      await lock(tx, "contact:" + c.id);
      await invalidate(tx, c.id, userId);
      await tx.contact.update({
        where: { id: c.id },
        data: { status: "DO_NOT_CONTACT" },
      });
    }
    await tx.suppression.upsert({
      where: suppressionKey(normalized),
      create: { email: normalized, reason, userId },
      update: { reason, userId },
    });
    await audit(tx, userId, "SUPPRESSION_ADDED", normalized, { reason });
  });
}
export async function simulate(
  userId: string,
  id: string,
  version: number,
  client: PrismaClient = db,
) {
  return client.$transaction(async (tx) => {
    await actor(tx, userId);
    await lock(tx, "delivery-global");
    const initial = await tx.draft.findUniqueOrThrow({ where: { id } });
    await lock(tx, "contact:" + initial.contactId);
    const d = await tx.draft.findUniqueOrThrow({
      where: { id },
      include: { contact: true },
    });
    if (d.version !== version) throw new PolicyError("Veraltete Version.", 409);
    const v = await tx.draftVersion.findUniqueOrThrow({
      where: { draftId_version: { draftId: id, version } },
    });
    verifiedContact(d.contact);
    if (
      v.contactRevision !== d.contact.revision ||
      v.recipient !== d.contact.email
    )
      throw new PolicyError("Kontakt geändert.");
    if (await tx.suppression.findUnique({ where: suppressionKey(v.recipient) }))
      throw new PolicyError("Adresse auf Sperrliste.");
    const approval = await tx.approval.findFirst({
      where: { draftId: id, version, hash: v.hash, status: "APPROVED" },
    });
    if (!approval) throw new PolicyError("Freigabe der exakten Version fehlt.");
    const legal = await tx.legalReview.findFirst({
      where: { contactId: d.contactId },
      orderBy: { createdAt: "desc" },
    });
    legalAllowed(legal, d.contact.revision, d.contact.publicAuthority);
    const key = `simulation:${id}:${version}`;
    const prior = await tx.delivery.findUnique({
      where: { idempotencyKey: key },
    });
    if (prior) return { delivery: prior, reused: true };
    if (
      await tx.delivery.findFirst({
        where: {
          recipient: v.recipient,
          status: { in: ["SIMULATED", "SENT", "SEND_READY", "REPLIED"] },
        },
      })
    )
      throw new PolicyError(
        "Doppelversand blockiert; bereits simuliert oder versandt.",
        409,
      );
    const limit = Number(process.env.DAILY_SEND_LIMIT ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500)
      throw new PolicyError("Ungültiges Tageslimit.");
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    if (
      (await tx.delivery.count({
        where: {
          createdAt: { gte: since },
          status: { in: ["SIMULATED", "SENT", "SEND_READY"] },
        },
      })) >= limit
    )
      throw new PolicyError("Tageslimit erreicht.");
    const messageId = `<${randomUUID()}@${isOperator() ? "akquise.studiojeker.ch" : "studioone.invalid"}>`;
    await renderLocalMessage({ ...v, messageId });
    const delivery = await tx.delivery.create({
      data: {
        draftId: id,
        version,
        recipient: v.recipient,
        hash: v.hash,
        status: "SIMULATED",
        messageId,
        idempotencyKey: key,
      },
    });
    await audit(tx, userId, "LOCAL_SIMULATION", delivery.id, {
      messageId,
      version,
    });
    return { delivery, reused: false };
  });
}

// Same lock order as SMTP dispatch: a saved reply prevents subsequent claims.
export async function recordContactReply(
  userId: string,
  contactId: string,
  raw: unknown,
) {
  const input = replyInput.parse(raw);
  return db.$transaction(
    async (tx) => {
      await actor(tx, userId);
      await lock(tx, "delivery-global");
      await lock(tx, "contact:" + contactId);
      const contact = await tx.contact.findUniqueOrThrow({
        where: { id: contactId },
      });
      if (contact.revision !== input.revision)
        throw new PolicyError("Kontakt wurde geändert. Bitte neu öffnen.", 409);
      const email = normalizeEmail(contact.email);
      // Shared mailboxes must not remain eligible through a second contact record.
      const contacts = email
        ? await tx.contact.findMany({
            where: { email: { equals: email, mode: "insensitive" } },
          })
        : [contact];
      const blocked =
        input.outcome === "DO_NOT_CONTACT" ||
        contact.status === "DO_NOT_CONTACT" ||
        Boolean(
          email && (await tx.suppression.findUnique({ where: suppressionKey(email) })),
        );
      for (const c of contacts) {
        await lock(tx, "contact:" + c.id);
        await invalidate(tx, c.id, userId);
        await tx.contact.update({
          where: { id: c.id },
          data: {
            replyOutcome: blocked ? "DO_NOT_CONTACT" : input.outcome,
            replyNote: input.note,
            repliedAt: new Date(),
            followUpOn: blocked ? "" : input.followUpOn,
            status: blocked ? "DO_NOT_CONTACT" : "REPLIED",
            revision: { increment: 1 },
          },
        });
      }
      const drafts = await tx.draft.findMany({
        where: { contactId: { in: contacts.map((c) => c.id) } },
        select: { id: true },
      });
      await tx.mailQueueItem.updateMany({
        where: {
          status: "QUEUED",
          OR: [
            { draftId: { in: drafts.map((d) => d.id) } },
            ...(email
              ? [{ recipient: { equals: email, mode: "insensitive" as const } }]
              : []),
          ],
        },
        data: {
          status: "CANCELLED",
          error: "Antwort erfasst – keine weitere automatische Akquise.",
        },
      });
      if (email) {
        await tx.delivery.updateMany({
          where: {
            recipient: { equals: email, mode: "insensitive" },
            mode: "PRODUCTION",
            status: "SENT",
          },
          data: { status: "REPLIED" },
        });
        if (blocked)
          await tx.suppression.upsert({
            where: suppressionKey(email),
            create: {
              email,
              reason: input.note || "Nicht mehr kontaktieren",
              userId,
            },
            update: { reason: input.note || "Nicht mehr kontaktieren", userId },
          });
      }
      await audit(tx, userId, "CONTACT_REPLY_RECORDED", contactId, {
        outcome: blocked ? "DO_NOT_CONTACT" : input.outcome,
        note: input.note,
        followUpOn: blocked ? "" : input.followUpOn,
        contactIds: contacts.map((c) => c.id),
      });
      return { ok: true };
    },
    { timeout: 35000 },
  );
}
