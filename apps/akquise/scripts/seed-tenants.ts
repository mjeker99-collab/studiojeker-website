/**
 * Legt die erfundenen Testfirmen an. Läuft nur in der isolierten Testumgebung
 * oder ausdrücklich lokal; wiederholbar, bestehende Einträge bleiben.
 */
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { hashPassword } from "../lib/auth";
import { isolatedTestEnvironment } from "../lib/config.mjs";
import { db } from "../lib/db";
import { personKey } from "../lib/policy";
import { createSeries } from "../lib/studio/service";
import { storeAsset } from "../lib/studio/assets";
import { multiTenant, runAsSystem, runAsTenant } from "../lib/tenancy/context";
import { demoCompanies, demoOperator } from "../lib/tenancy/demo-data";
import { assertSeparation } from "../lib/tenancy/guard";
import { loadTenant } from "../lib/tenancy/session";

if (!multiTenant() || !(isolatedTestEnvironment() || process.env.ALLOW_SYNTHETIC_SEED === "true"))
  throw new Error("Testfirmen nur in der isolierten Testumgebung anlegen.");
await runAsSystem(assertSeparation);

async function people(organizationId: string, list: (typeof demoCompanies)[number]["people"]) {
  for (const person of list)
    await runAsSystem(async () => {
      if (await db.user.findUnique({ where: { email: person.email } })) return;
      await db.user.create({
        data: {
          ...person,
          organizationId,
          // Zufällig und nirgends ausgegeben: Anmeldung per Testknopf oder Passwort-Link.
          passwordHash: hashPassword(randomBytes(24).toString("base64url")),
        },
      });
    });
}
await runAsSystem(async () => {
  if (await db.studioOrganization.findUnique({ where: { id: demoOperator.id } })) return;
  await db.studioOrganization.create({
    data: { id: demoOperator.id, name: demoOperator.name, plan: "pro", brand: {} },
  });
});
await people(demoOperator.id, demoOperator.people);

for (const company of demoCompanies) {
  await runAsSystem(async () => {
    if (await db.studioOrganization.findUnique({ where: { id: company.id } })) return;
    await db.studioOrganization.create({
      data: {
        id: company.id,
        name: company.name,
        plan: company.plan,
        profile: company.profile,
        knowledge: company.knowledge,
        brand: {
          claim: company.profile.claim,
          tone: company.knowledge.voice,
          services: company.knowledge.offers,
          audiences: company.knowledge.audiences,
        },
      },
    });
  });
  await people(company.id, company.people);
  const tenant = await loadTenant(company.id);
  if (!tenant) continue;
  await runAsTenant(tenant, async () => {
    if (await db.contact.count()) return;
    const admin = await db.user.findUniqueOrThrow({ where: { email: company.people[0].email } });
    await db.contact.createMany({
      data: company.contacts.map((c) => ({
        ...c,
        salutation: c.firstName === "Clara" ? "Frau" : "Herr",
        email: `${c.firstName}.${c.lastName}@${c.organisation.split(" ")[1].toLowerCase()}.example`.toLowerCase(),
        personKey: personKey(c.firstName, c.lastName, c.organisation),
        sourceUrl: "https://example.com/testdaten",
        confidence: "VERIFIED",
        verifiedAt: new Date(),
        status: "VERIFIED" as const,
        notes: "ERFUNDENE TESTDATEN. Keine reale Person oder Organisation.",
      })),
    });
    // Verified and simulated. Open around the clock, so that sending can be tried at any time.
    await db.mailSender.create({
      data: { address: company.profile.senderEmail, transport: "SIMULATED", status: "VERIFIED", verifiedAt: new Date(), updatedBy: admin.id },
    });
    await db.mailSchedule.create({
      data: { id: company.id, weekdaysOnly: false, startHour: 0, endHour: 24, intervalMinutes: 1 },
    });
    const campaign = await db.campaign.create({
      data: {
        ...company.campaign,
        startsAt: new Date("2027-02-01T08:00:00Z"),
        endsAt: new Date("2027-03-31T16:00:00Z"),
        ownerId: admin.id,
      },
    });
    // With real posts, so that texts and images can be tried right away.
    await createSeries(admin.id, {
      title: company.series.title,
      topic: company.series.topic,
      offer: company.knowledge.offers,
      goal: company.campaign.goal,
      audience: company.campaign.audience,
      tone: company.knowledge.voice,
      channels: ["INSTAGRAM", "LINKEDIN"],
      count: 1,
      formats: ["1:1"],
      campaignId: campaign.id,
      customerId: null,
      referenceAssetIds: [],
      workspace: "CONTENT_DRAFT",
    });
    await db.libraryItem.create({
      data: { kind: "TEXT", title: `Notiz ${company.profile.senderName}`, text: company.note, rights: "Testdaten" },
    });
    await storeAsset(
      admin.id,
      await sharp({ create: { width: 1200, height: 800, channels: 3, background: company.color } })
        .png()
        .toBuffer(),
      `Testbild ${company.name.split(" ")[0]}.png`,
      "ORIGINAL",
    );
  });
}
console.log(`Testfirmen bereit: ${demoCompanies.map((c) => c.name).join(", ")}.`);
await db.$disconnect();
