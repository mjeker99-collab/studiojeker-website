import { orgId } from "../tenancy/context";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import { PolicyError } from "../policy";
import { audit } from "../workflow";
import { hubActor } from "./workflow";
import { objectStore } from "../studio/storage";

// E-mails cannot play video. A newsletter links to a small public page that
// plays a library video. The link is unguessable and can be revoked.

export async function shareNewsletterVideo(actor: string, assetId: string) {
  return db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    const asset = await tx.studioAsset.findFirst({
      where: { id: assetId, organizationId: orgId(), deletedAt: null },
    });
    if (!asset || !asset.mime.startsWith("video/"))
      throw new PolicyError("Nur Videos aus der Bibliothek können verlinkt werden.", 404);
    const existing = await tx.newsletterVideoShare.findFirst({
      where: { assetId, organizationId: orgId(), revokedAt: null },
    });
    if (existing) return { token: existing.token, name: asset.name };
    const token = randomBytes(24).toString("base64url");
    await tx.newsletterVideoShare.create({ data: { token, assetId, createdBy: actor } });
    await audit(tx, actor, "NEWSLETTER_VIDEO_SHARED", assetId, { name: asset.name });
    return { token, name: asset.name };
  });
}

export async function revokeNewsletterVideo(actor: string, token: string) {
  return db.$transaction(async (tx) => {
    await hubActor(tx, actor);
    const share = await tx.newsletterVideoShare.findFirst({ where: { token, organizationId: orgId(), revokedAt: null } });
    if (!share) throw new PolicyError("Video-Link nicht gefunden.", 404);
    await tx.newsletterVideoShare.update({ where: { id: share.id }, data: { revokedAt: new Date() } });
    await audit(tx, actor, "NEWSLETTER_VIDEO_REVOKED", share.assetId, {});
    return { revoked: true };
  });
}

const validToken = (token: string) => /^[A-Za-z0-9_-]{32}$/.test(token);

/** Public lookup for /v/<token>; never reveals whether a revoked link existed. */
export async function publicVideo(token: string) {
  if (!validToken(token)) throw new PolicyError("Video nicht verfügbar.", 404);
  const share = await db.newsletterVideoShare.findUnique({ where: { token } });
  if (!share || share.revokedAt) throw new PolicyError("Video nicht verfügbar.", 404);
  const asset = await db.studioAsset.findFirst({ where: { id: share.assetId, deletedAt: null } });
  if (!asset || !asset.mime.startsWith("video/")) throw new PolicyError("Video nicht verfügbar.", 404);
  return asset;
}

export async function publicVideoBytes(token: string) {
  const asset = await publicVideo(token);
  return { asset, bytes: await objectStore().get(asset.objectKey) };
}
