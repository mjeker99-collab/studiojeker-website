import { db } from "./db";
import { ORG } from "./studio/input";

/**
 * Lean figures for the V1 Cockpit. Only values that exist in the database are
 * returned; anything not connected (offers, invoices, revenue) stays absent so
 * the UI can mark it as not available instead of showing invented numbers.
 */
export async function cockpitState(now = new Date()) {
  const in7Days = new Date(now.getTime() + 7 * 86400000);
  const last30Days = new Date(now.getTime() - 30 * 86400000);
  const visible = { organizationId: ORG, archivedAt: null };
  const [review, scheduled, runningCampaigns, published, newLeads] =
    await Promise.all([
      db.marketingContent.findMany({
        where: { ...visible, status: "IN_REVIEW" },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, title: true, kind: true },
      }),
      db.marketingContent.findMany({
        where: {
          ...visible,
          status: { not: "DONE" },
          scheduledAt: { gte: now, lte: in7Days },
        },
        orderBy: { scheduledAt: "asc" },
        take: 5,
        select: { id: true, title: true, kind: true, scheduledAt: true },
      }),
      db.campaign.count({
        where: {
          organizationId: ORG,
          startsAt: { lte: now },
          endsAt: { gte: now },
        },
      }),
      db.manualPublication.count({
        where: {
          publishedAt: { gte: last30Days },
          content: { organizationId: ORG },
        },
      }),
      db.contact.count({
        where: { organizationId: ORG, createdAt: { gte: last30Days } },
      }),
    ]);
  const section = (kind: string) =>
    kind === "NEWSLETTER" ? "Newsletter" : "Social Media";
  return {
    review: review.map((c) => ({
      id: c.id,
      title: c.title,
      section: section(c.kind),
    })),
    scheduled: scheduled.map((c) => ({
      id: c.id,
      title: c.title,
      section: section(c.kind),
      at: c.scheduledAt!.toISOString(),
    })),
    figures: {
      newLeads30: newLeads,
      runningCampaigns,
      published30: published,
    },
  };
}
