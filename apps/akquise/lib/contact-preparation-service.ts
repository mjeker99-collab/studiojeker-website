import { suppressionKey } from "./tenancy/context";
import { z } from "zod";
import { normalizeSourceUrl, sourceUrlIssue } from "./contact-source-url";
import { db } from "./db";
import { contactInput } from "./import";
import { contactPreparation } from "./contact-preparation";
import { PolicyError } from "./policy";
import { saveContact, newDraft } from "./workflow";
import { allowedAccount } from "./config.mjs";

const idsInput = z
  .object({ ids: z.array(z.string().min(1).max(100)).min(1).max(200) })
  .strict();
const fieldsInput = z
  .object({
    sourceUrl: z
      .string()
      .trim()
      .max(4000, "Die Quellenadresse ist zu lang.")
      .transform(normalizeSourceUrl)
      .refine(
        (value) => !sourceUrlIssue(value),
        "Bitte eine gültige Website-Adresse eingeben, zum Beispiel firma.ch/team.",
      )
      .optional(),
    verifiedAt: z.union([z.literal(""), z.string().datetime()]).optional(),
    confidence: z
      .enum(["UNCONFIRMED", "ESTIMATED", "GENERAL", "VERIFIED"])
      .optional(),
    hook: z.string().trim().max(4000).optional(),
  })
  .strict();
const editInput = z
  .object({
    id: z.string().min(1).max(100),
    revision: z.number().int().positive(),
    values: fieldsInput.optional(),
  })
  .strict();
const previewInput = idsInput.extend({
  shared: fieldsInput.optional(),
  edits: z.array(editInput).max(200).optional(),
});
const applyInput = z
  .object({
    confirmed: z.literal(true),
    shared: fieldsInput.optional(),
    contacts: z.array(editInput).min(1).max(200),
  })
  .strict();
function parsePreparation<T extends z.ZodType>(
  schema: T,
  raw: unknown,
): z.infer<T> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const fields: Record<string, string> = {
    sourceUrl: "Quellenadresse",
    verifiedAt: "Prüfdatum",
    confidence: "Prüfstatus",
    hook: "Anknüpfungspunkt",
    confirmed: "Bestätigung",
    revision: "Kontaktstand",
  };
  const messages = parsed.error.issues.map((issue) => {
    const key = String(issue.path.at(-1));
    if (key === "sourceUrl")
      return "Quellenadresse: Bitte eine gültige Website-Adresse eingeben, zum Beispiel firma.ch/team.";
    if (key === "verifiedAt")
      return "Prüfdatum: Bitte ein gültiges Datum auswählen.";
    if (key === "confirmed")
      return "Bitte die Angaben vor dem Speichern bestätigen.";
    return `${fields[key] || "Auswahl"}: Bitte die Eingabe prüfen und erneut speichern.`;
  });
  throw new PolicyError([...new Set(messages)].join(" "));
}
export async function prepareContacts(
  userId: string,
  action: string,
  raw: unknown,
) {
  const user = await db.user.findFirst({ where: { id: userId, active: true } });
  if (!user || !allowedAccount(user))
    throw new PolicyError("Keine Berechtigung.", 403);
  if (action === "preview") {
    const { ids, shared, edits = [] } = parsePreparation(previewInput, raw);
    if (
      new Set(edits.map((e) => e.id)).size !== edits.length ||
      edits.some((e) => !ids.includes(e.id))
    )
      throw new PolicyError("Bearbeitete Kontakte passen nicht zur Auswahl.");
    const contacts = await db.contact.findMany({ where: { id: { in: ids } } });
    const suppressed = new Set(
      (
        await db.suppression.findMany({
          where: { email: { in: contacts.map((c) => c.email) } },
          select: { email: true },
        })
      ).map((s) => s.email),
    );
    const unavailable: { id: string; message: string }[] = [];
    const proposals = [...new Set(ids)].flatMap((id) => {
      const c = contacts.find((item) => item.id === id);
      if (!c) {
        unavailable.push({ id, message: "Kontakt wurde entfernt." });
        return [];
      }
      const edit = edits.find((e) => e.id === id);
      const stale = edit && edit.revision !== c.revision;
      const p = contactPreparation(c, new Date(), {
        shared,
        values: stale ? undefined : edit?.values,
      });
      if (suppressed.has(c.email)) {
        p.issues.push("Adresse auf Sperrliste.");
        p.ready = false;
      }
      if (stale) {
        p.issues.push("Kontakt wurde geändert. Angaben erneut prüfen.");
        p.ready = false;
      }
      return [p];
    });
    return { contacts: proposals, unavailable };
  }
  if (action === "apply" || action === "prepare" || action === "save") {
    const data = parsePreparation(applyInput, raw);
    const results = [];
    for (const item of data.contacts.filter(
      (c, i, a) => a.findIndex((v) => v.id === c.id) === i,
    )) {
      let saved = false;
      let revision = item.revision;
      try {
        const c = await db.contact.findUnique({ where: { id: item.id } });
        if (!c || c.revision !== item.revision)
          throw new PolicyError(
            "Kontakt wurde geändert. Vorschau neu laden.",
            409,
          );
        if (await db.suppression.findUnique({ where: suppressionKey(c.email) }))
          throw new PolicyError("Adresse auf Sperrliste.");
        const p = contactPreparation(c, new Date(), {
          shared: data.shared,
          values: item.values,
        });
        if (!p.ready && action !== "save")
          throw new PolicyError(p.issues.join(" "));
        // Save useful partial data without marking an incomplete contact verified.
        // The existing saveContact validation and approval invalidation still apply.
        if (action === "save" && !p.ready && p.patch.confidence === "VERIFIED")
          p.patch.confidence = c.confidence;

        if (p.changed) {
          // Explicit field allowlist; never copy Prisma fields, approvals or
          // newsletter metadata from notes into the contact update.
          const original = Object.fromEntries(
            Object.keys(contactInput.shape).map((key) => [
              key,
              key === "verifiedAt"
                ? (c.verifiedAt?.toISOString() ?? "")
                : c[key as keyof typeof c],
            ]),
          );
          const updated = await saveContact(
            userId,
            { ...original, ...p.patch },
            c.id,
            item.revision,
          );
          saved = true;
          revision = updated.revision;
        }
        const draft =
          action === "prepare" ? await newDraft(userId, c.id, true) : null;
        results.push({
          id: item.id,
          ok: true,
          revision,
          draftId: draft?.id,
          message: draft
            ? "Prüfdaten übernommen. Persönlicher Entwurf bereit."
            : p.changed
              ? "Prüfdaten übernommen."
              : "Prüfdaten bereits vollständig.",
        });
      } catch (error) {
        if (!(error instanceof PolicyError)) throw error;
        results.push({
          id: item.id,
          ok: false,
          revision,
          message:
            (saved ? "Prüfdaten gespeichert; Entwurf noch offen: " : "") +
            error.message,
        });
      }
    }
    return { results };
  }
  if (action === "drafts") {
    const { ids } = parsePreparation(idsInput, raw);
    const results = [];
    for (const id of new Set(ids)) {
      try {
        const draft = await newDraft(userId, id, true);
        results.push({
          id,
          ok: true,
          message:
            "Entwurf bereit (vorhandener aktueller Entwurf wird wiederverwendet).",
          draftId: draft.id,
        });
      } catch (error) {
        if (!(error instanceof PolicyError)) throw error;
        results.push({ id, ok: false, message: error.message });
      }
    }
    return { results };
  }
  throw new PolicyError("Nicht gefunden.", 404);
}
