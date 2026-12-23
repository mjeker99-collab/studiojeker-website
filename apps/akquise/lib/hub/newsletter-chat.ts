import { orgId } from "../tenancy/context";
import { db } from "../db";
import { PolicyError } from "../policy";
import { audit } from "../workflow";
import {  briefingSchema } from "../studio/input";
import { contentInput } from "./input";
import { hubActor, saveContentInTx } from "./workflow";
import { manualNewsletterKeys, mergeNewsletterEdit, newsletterEditTarget, releaseNamed } from "./newsletter-edit";
import { getNewsletterTemplate, newsletterText } from "./newsletter-template";
import { regionLabel, slotLabels } from "./newsletter-labels";
import { verifyNewsletterImageChanges } from "./newsletter-image-check";

export async function newsletterSession(actor: string, raw: unknown) {
  const target = newsletterEditTarget.parse(raw);
  return db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"hub:" + target.id}))`;
    const content = await tx.marketingContent.findFirst({
      where: { id: target.id, organizationId: orgId(), kind: "NEWSLETTER", archivedAt: null },
      include: { versions: { where: { version: target.version } } },
    });
    if (!content || content.version !== target.version || !content.versions[0])
      throw new PolicyError("Newsletter wurde geändert. Bitte neu öffnen.", 409);
    const payload = contentInput.parse(content.versions[0].payload);
    if (!payload.newsletter) throw new PolicyError("Newsletter-Vorlage fehlt.");
    if (content.studioSeriesId) return { seriesId: content.studioSeriesId };
    const campaign = content.campaignId
      ? await tx.campaign.findFirst({ where: { id: content.campaignId, organizationId: orgId() } })
      : null;
    const briefing = briefingSchema.parse({
      title: content.title, topic: "Newsletter im Dialog bearbeiten",
      offer: "Nur bestätigte Angaben aus dem Newsletter verwenden",
      goal: "Gezielte Änderungen am geöffneten Newsletter",
      audience: payload.audience || "Bestehende Newsletter-Zielgruppe",
      tone: "Schweizer Hochdeutsch", channels: ["INSTAGRAM"], count: 1,
      formats: ["4:5"], campaignId: content.campaignId,
      customerId: campaign?.customerId || null, referenceAssetIds: [], brandRules: [],
    });
    // A newsletter conversation does not create any social-post placeholder.
    const series = await tx.studioSeries.create({ data: {
      title: content.title, ownerId: actor, organizationId: orgId(),
      customerId: campaign?.customerId || null, briefing,
    } });
    await tx.marketingContent.update({ where: { id: content.id }, data: { studioSeriesId: series.id } });
    await audit(tx, actor, "NEWSLETTER_DIALOG_CREATED", content.id, { seriesId: series.id });
    return { seriesId: series.id };
  });
}

/**
 * Applies a stored AI answer to the newsletter. Safe to repeat and never
 * calls the AI provider again (no new cost).
 * - Merges onto the latest version: the user's own edits since the AI started
 *   are kept (preferAi = true replaces them with the AI text).
 * - Image proposals that cannot be verified are skipped; text still applies.
 */
export type NewsletterApplyResult = {
  id: string; applied: true; changed: boolean; repeated?: boolean; version?: number;
  skipped: { label: string; reason: string }[]; conflicts: string[];
};
type AppliedSummary = { skipped?: { label: string; reason: string }[]; conflicts?: string[]; version?: number };

export async function applyNewsletterJob(
  actor: string, id: string, options: { preferAi?: boolean } = {},
): Promise<NewsletterApplyResult> {
  // Read and verify images outside the transaction (network calls).
  const prepared = await db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    const job = await tx.studioJob.findFirst({ where: { id, organizationId: orgId(), kind: "CHAT" } });
    if (!job || !["SUCCEEDED", "APPLIED"].includes(job.status))
      throw new PolicyError("Die Antwort des KI-Assistenten ist noch nicht verfügbar.", 409);
    const input = job.input as { request?: { newsletterEdit?: unknown; message?: string } };
    const target = newsletterEditTarget.parse(input.request?.newsletterEdit);
    const content = await tx.marketingContent.findFirst({
      where: { id: target.id, organizationId: orgId(), kind: "NEWSLETTER", studioSeriesId: job.seriesId, archivedAt: null },
    });
    if (!content) throw new PolicyError("Newsletter nicht gefunden oder im Papierkorb.", 404);
    const [base, current] = await Promise.all([
      tx.marketingVersion.findUnique({ where: { contentId_version: { contentId: content.id, version: target.version } } }),
      tx.marketingVersion.findUniqueOrThrow({ where: { contentId_version: { contentId: content.id, version: content.version } } }),
    ]);
    if (!base) throw new PolicyError("Ausgangsfassung nicht gefunden.", 409);
    const history = await tx.marketingVersion.findMany({
      where: { contentId: content.id, version: { lte: target.version } }, select: { version: true, payload: true },
    });
    const applied = await tx.studioJob.findMany({
      where: { seriesId: job.seriesId, organizationId: orgId(), kind: "CHAT", status: "APPLIED" }, select: { result: true },
    });
    const aiVersions = new Set(applied.map((j) => (j.result as { applied?: { version?: number } })?.applied?.version)
      .filter((v): v is number => typeof v === "number"));
    const manual = manualNewsletterKeys(history.map((h) => ({ version: h.version, payload: contentInput.parse(h.payload) })), aiVersions);
    return { job, target, content, base: contentInput.parse(base.payload), current: contentInput.parse(current.payload),
      message: input.request?.message || "", manual };
  });
  const { job, content, base, current, message } = prepared;
  const result = job.result as { reply?: string; applied?: AppliedSummary };
  if (job.status === "APPLIED" && !options.preferAi)
    return { id: content.id, applied: true, changed: false, repeated: true,
      skipped: result.applied?.skipped || [], conflicts: result.applied?.conflicts || [], version: result.applied?.version };
  const slots = getNewsletterTemplate(current.newsletter!.templateId).slots.filter((s) => !s.special);
  const labels = slotLabels(slots);
  const regionOf = (key: string) => {
    const slot = slots.find((s) => s.key === key);
    return slot ? [regionLabel(slot.region), slot.region] : [];
  };
  const merged = mergeNewsletterEdit({
    base, current, raw: JSON.parse(result.reply || ""), message, preferAi: options.preferAi, labels,
    manual: releaseNamed(prepared.manual, message, regionOf),
  });
  // Verify each new image separately; a failure keeps the previous image only.
  const next = merged.next;
  for (const key of merged.imageKeys) {
    const probe = { ...current, newsletter: { ...current.newsletter!, fields: { ...current.newsletter!.fields, [key]: next.newsletter!.fields[key] } } };
    try {
      await verifyNewsletterImageChanges(current, probe);
    } catch {
      next.newsletter!.fields[key] = current.newsletter!.fields[key];
      const region = slots.find((s) => s.key === key)?.region;
      for (const s of slots) if (s.region === region && s.kind === "alt") next.newsletter!.fields[s.key] = current.newsletter!.fields[s.key];
      merged.skipped.push({ key, label: labels[key] || key, reason: "IMAGE" });
    }
  }
  const final = contentInput.parse({ ...next, body: newsletterText(next.newsletter!) });
  const changed = JSON.stringify(final) !== JSON.stringify(current);
  const summary = {
    skipped: merged.skipped.map(({ label, reason }) => ({ label, reason })),
    conflicts: merged.conflicts,
  };
  return db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"studio-job:" + id}))`;
    const fresh = await tx.studioJob.findUniqueOrThrow({ where: { id } });
    if (fresh.status === "APPLIED" && !options.preferAi)
      return { id: content.id, applied: true as const, changed: false, repeated: true, ...summary };
    let version = content.version;
    if (changed) {
      // Expected version guards against a save that happened in between.
      const saved = await saveContentInTx(tx, actor, final, content.id, content.version);
      version = saved.version;
    }
    await tx.studioJob.update({
      where: { id },
      data: { status: "APPLIED", result: { ...(fresh.result as object), applied: { ...summary, version } } },
    });
    await audit(tx, actor, "NEWSLETTER_GPT_APPLIED", content.id, {
      jobId: id, sourceVersion: prepared.target.version, baseOfMerge: content.version, version, changed,
      skipped: summary.skipped.length, conflicts: summary.conflicts.length, preferAi: !!options.preferAi,
    });
    return { id: content.id, applied: true as const, changed, version, ...summary };
  }, { timeout: 15000 });
}
