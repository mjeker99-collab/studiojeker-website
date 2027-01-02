import { db } from "./db";
import { ORG } from "./studio/input";

/** Archivierte Inhalte (Newsletter, Beiträge, Website-Texte), nur lesend. */
export async function archivedProjects() {
  const rows = await db.marketingContent.findMany({
    where: { organizationId: ORG, archivedAt: { not: null } },
    orderBy: { archivedAt: "desc" },
    take: 60,
    select: {
      id: true,
      title: true,
      kind: true,
      archivedAt: true,
      campaign: { select: { title: true } },
    },
  });
  const kinds: Record<string, string> = {
    NEWSLETTER: "Newsletter",
    SOCIAL: "Social Media",
    WEBSITE: "Website",
  };
  return {
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: kinds[r.kind] || "Inhalt",
      campaign: r.campaign?.title ?? "",
      archivedAt: r.archivedAt!.toISOString(),
    })),
  };
}
