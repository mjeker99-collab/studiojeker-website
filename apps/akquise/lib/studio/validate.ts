import { orgId } from "../tenancy/context";
import type { Tx } from "../workflow";
import { PolicyError } from "../policy";
import { logoHash } from "./config";
import {  type StudioSnapshot } from "./input";
export async function validateStudio(tx: Tx, s: StudioSnapshot) {
  if (s.organizationId !== orgId())
    throw new PolicyError("Serie nicht zugänglich.", 403);
  if (
    !(await tx.studioSeries.findFirst({
      where: { id: s.seriesId, organizationId: orgId() },
    }))
  )
    throw new PolicyError("Serie nicht zugänglich.", 403);
  if (s.logoSha256 !== logoHash())
    throw new PolicyError("Original-Logo stimmt nicht überein.", 409);
  if (s.brandProfile?.logoAssetId) {
    const logo = await tx.studioAsset.findFirst({
      where: {
        id: s.brandProfile.logoAssetId,
        organizationId: orgId(),
        deletedAt: null,
        mime: { startsWith: "image/" },
      },
    });
    if (!logo || logo.sha256 !== s.brandLogoSha256)
      throw new PolicyError("Markenlogo-Version nicht zugänglich.", 403);
  }
  for (const [id, hash, font] of [
    [s.motifAssetId, s.motifSha256, false],
    [s.fontAssetId, s.fontSha256, true],
    [s.graphics?.logoAssetId, s.graphics?.logoSha256, false],
  ] as const) {
    if (!id) {
      if (hash) throw new PolicyError("Asset-Prüfsumme ohne Datei.");
      continue;
    }
    const a = await tx.studioAsset.findFirst({
      where: { id, organizationId: orgId(), deletedAt: null },
    });
    if (
      !a ||
      a.sha256 !== hash ||
      (font ? a.kind !== "FONT" : !a.mime.startsWith("image/"))
    )
      throw new PolicyError("Datei oder Version nicht zugänglich.", 403);
  }
}
