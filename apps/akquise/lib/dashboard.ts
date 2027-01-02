import { db } from "./db";
import { ORG } from "./studio/input";

// Only project metadata is needed on the start page, not assets or editor history.
export async function dashboardState() {
  const [campaigns, series, websites, contents] = await Promise.all([
    db.campaign.findMany({
      where: { organizationId: ORG },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: {
        id: true,
        title: true,
        updatedAt: true,
        customer: { select: { name: true } },
      },
    }),
    db.studioSeries.findMany({
      // Newsletter conversations are listed as newsletters below.
      where: {
        organizationId: ORG,
        concept: { is: null },
        contents: { none: { kind: "NEWSLETTER" } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        title: true,
        createdAt: true,
        customer: { select: { name: true } },
        contents: {
          where: { archivedAt: null },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: { updatedAt: true },
        },
        jobs: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    }),
    db.websiteProject.findMany({
      where: { organizationId: ORG },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: { id: true, name: true, updatedAt: true },
    }),
    db.marketingContent.findMany({
      where: {
        organizationId: ORG,
        archivedAt: null,
        OR: [
          { kind: "NEWSLETTER" },
          { kind: "SOCIAL", workspace: "SOCIAL_POST", studioSeriesId: null },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: {
        id: true,
        title: true,
        kind: true,
        updatedAt: true,
        campaign: { select: { customer: { select: { name: true } } } },
      },
    }),
  ]);
  const seriesDate = (p: (typeof series)[number]) =>
    [p.createdAt, p.contents[0]?.updatedAt, p.jobs[0]?.createdAt]
      .filter((d): d is Date => !!d)
      .reduce((a, b) => (a > b ? a : b));
  return {
    projects: [
      ...campaigns.map((p) => ({
        id: p.id,
        title: p.title,
        section: "Kampagnen" as const,
        kind: "Kampagne",
        customer: p.customer?.name,
        date: p.updatedAt.toISOString(),
        dateLabel: "Bearbeitet",
      })),
      ...contents.map((p) => ({
        id: p.id,
        title: p.title,
        section:
          p.kind === "NEWSLETTER"
            ? ("Newsletter" as const)
            : ("Social Media" as const),
        kind: p.kind === "NEWSLETTER" ? "Newsletter" : "Social-Media-Beitrag",
        customer: p.campaign?.customer?.name,
        date: p.updatedAt.toISOString(),
        dateLabel: "Bearbeitet",
      })),
      ...series
        .sort((a, b) => seriesDate(b).getTime() - seriesDate(a).getTime())
        .slice(0, 12)
        .map((p) => ({
          id: p.id,
          title: p.title,
          section: "Content-Studio" as const,
          kind: "Content-Projekt",
          customer: p.customer?.name,
          date: seriesDate(p).toISOString(),
          dateLabel: "Bearbeitet",
        })),
      ...websites.map((p) => ({
        id: p.id,
        title: p.name,
        section: "Website" as const,
        kind: "Website",
        customer: undefined,
        date: p.updatedAt.toISOString(),
        dateLabel: "Bearbeitet",
      })),
    ].sort((a, b) => b.date.localeCompare(a.date)),
  };
}
