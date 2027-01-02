import { db } from "./db";
import { dashboardState } from "./dashboard";
import { ORG } from "./studio/input";

/**
 * «Zuletzt bearbeitet» für den angemeldeten Benutzer: abgeleitet aus seinen
 * eigenen Einträgen im Änderungsprotokoll (Audit). Angezeigt werden nur
 * Objekte, die noch existieren und wieder geöffnet werden können.
 */
/** Automatische Vorgänge (Import, Abgleich, Freigaben) gelten nicht als «bearbeitet». */
const automatic =
  /_IMPORTED$|RECONCILED|_SYNCED$|_EXPORTED|_REVOKED$|_GRANTED$|^LOCAL_SIMULATION$|^SEND_BLOCKED$/;

export async function userRecent(userId: string, limit = 5) {
  const audits = await db.audit.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 600,
    select: { entityId: true, createdAt: true, action: true },
  });
  const touched = new Map<string, Date>();
  for (const a of audits)
    if (!automatic.test(a.action) && !touched.has(a.entityId))
      touched.set(a.entityId, a.createdAt);
  if (!touched.size) return { items: [] };
  const ids = [...touched.keys()];
  const [{ projects }, customers, media] = await Promise.all([
    dashboardState(),
    db.customer.findMany({
      where: { id: { in: ids }, organizationId: ORG },
      select: { id: true, name: true },
    }),
    db.libraryItem.findMany({
      where: {
        id: { in: ids },
        organizationId: ORG,
        deletedAt: null,
        archivedAt: null,
      },
      select: { id: true, title: true, kind: true },
    }),
  ]);
  const items = [
    ...projects
      .filter((p) => touched.has(p.id))
      .map((p) => ({
        id: p.id,
        title: p.title,
        kind: p.kind,
        section: p.section as string,
        customer: p.customer,
        projectId: p.id as string | undefined,
        date: touched.get(p.id)!,
      })),
    ...customers.map((c) => ({
      id: c.id,
      title: c.name,
      kind: "Kunde",
      section: "Kunden",
      customer: undefined,
      projectId: undefined,
      date: touched.get(c.id)!,
    })),
    ...media.map((m) => ({
      id: m.id,
      title: m.title,
      kind: m.kind === "DOCUMENT" ? "Dokument" : "Medium",
      section: "Bibliothek",
      customer: undefined,
      projectId: undefined,
      date: touched.get(m.id)!,
    })),
  ]
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, limit)
    .map((i) => ({ ...i, date: i.date.toISOString() }));
  return { items };
}
