// Nur Designvorschau: erfundene Person, Kontakte und Inhalte.
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { designPreview } from "../lib/ai/simulation";
import { hashPassword } from "../lib/auth";
import { db } from "../lib/db";
import { importNewsletters } from "../lib/hub/newsletter-library";
import { contentInput } from "../lib/hub/input";
import { saveContentInTx } from "../lib/hub/workflow";
import { personKey } from "../lib/policy";
import { storeAsset } from "../lib/studio/assets";
import { createSeries, queueJob, runJob } from "../lib/studio/service";
import { newDraft } from "../lib/workflow";

if (!designPreview()) throw new Error("Nur in der isolierten Designvorschau.");
await db.studioOrganization.upsert({
  where: { id: "studiojeker" },
  create: { id: "studiojeker", name: "StudioONE Vorschau", brand: {} },
  update: {},
});
const user = await db.user.create({
  data: {
    name: "Testperson Vorschau",
    email: "testperson@vorschau.example",
    passwordHash: hashPassword(randomBytes(24).toString("base64url")),
  },
});
for (const [organisation, firstName, lastName, industry, region] of [
  ["Beispiel Architektur AG", "Anna", "Muster", "Architektur", "Solothurn"],
  ["Demo Immobilien GmbH", "Luca", "Beispiel", "Immobilien", "Bern"],
  ["Muster Maschinen AG", "Eva", "Müller-Test", "Industrie", "Olten"],
  ["Beispiel Schreinerei", "Jürg", "Demo", "Handwerk", "Grenchen"],
  ["Muster Stiftung", "Zoë", "Beispiel", "Stiftung", "Biel"],
]) {
  const contact = await db.contact.create({
    data: {
      organisation, firstName, lastName, industry, region,
      salutation: ["Luca", "Jürg"].includes(firstName) ? "Herr" : "Frau",
      email: `${randomBytes(3).toString("hex")}@kontakt.example`,
      personKey: personKey(firstName, lastName, organisation),
      sourceUrl: "https://example.com/testdaten",
      confidence: "VERIFIED", verifiedAt: new Date(), status: "VERIFIED",
      hook: "Erfundener Anknüpfungspunkt: neues Projekt auf der Website", service: "Imagefilm",
      notes: "ERFUNDENE TESTDATEN. Keine reale Person oder Organisation.",
    },
  });
  if (["Anna", "Luca"].includes(firstName)) await newDraft(user.id, contact.id);
}
const asset = (file: string, name: string) =>
  storeAsset(user.id, readFileSync(`scripts/preview-assets/${file}`), name, "ORIGINAL");
const image = await asset("wohnraum.jpg", "Beispielbild Wohnraum.jpg");
await asset("gebaeude.jpg", "Beispielbild Gebäude.jpg");
await db.campaign.create({
  data: {
    title: "Beispiel: Sichtbarkeit im Frühling", goal: "Bekannter werden", audience: "KMU der Region",
    startsAt: new Date("2027-03-01T08:00:00Z"), endsAt: new Date("2027-04-30T16:00:00Z"), ownerId: user.id,
  },
});
const series = await createSeries(user.id, {
  title: "Beispiel: Tag der offenen Tür", topic: "Einladung in die Werkstatt", offer: "Führung",
  goal: "Besucher gewinnen", audience: "Kundschaft aus der Region", tone: "Freundlich und klar",
  channels: ["INSTAGRAM", "LINKEDIN"], count: 1, formats: ["1:1"], campaignId: null, customerId: null, referenceAssetIds: [],
});
const job = await queueJob(user.id, {
  seriesId: series.id, kind: "CHAT", message: "Schreibe einen kurzen Beitrag, der zum Tag der offenen Tür einlädt.",
  contentId: null, requestKey: randomUUID(), referenceIds: [image.id], referenceRights: true, referenceTransfer: true, confirmedCosts: true,
});
await runJob(user.id, job.id);
// Bildbeispiel mit vier Ergebnissen
const pictures = await createSeries(user.id, {
  title: "Beispiel: Bild für Social Media", topic: "Neuer Wohnraum", offer: "", goal: "Aufmerksamkeit",
  audience: "Kundschaft aus der Region", tone: "Freundlich und klar",
  channels: ["INSTAGRAM"], count: 1, formats: ["1:1"], campaignId: null, customerId: null, referenceAssetIds: [],
});
const post = await db.marketingContent.findFirstOrThrow({ where: { studioSeriesId: pictures.id } });
for (const message of ["Bitte dunkler, wie am Abend.", "Bitte wärmer.", "Bitte einen anderen Ausschnitt.", "Bitte heller, für unseren nächsten Social-Beitrag."]) {
  const edit = await queueJob(user.id, {
    seriesId: pictures.id, kind: "IMAGE", photoEdit: true, message, contentId: post.id, requestKey: randomUUID(),
    referenceIds: [image.id], referenceRights: true, referenceTransfer: true, confirmedCosts: true,
  });
  await runJob(user.id, edit.id);
}
await importNewsletters(user.id);
// Zuletzt bearbeitet: ein eigener Newsletter-Entwurf.
const source = await db.marketingContent.findFirstOrThrow({
  where: { kind: "NEWSLETTER", title: { contains: "KMU" } },
  include: { versions: { orderBy: { version: "desc" }, take: 1 } },
}).catch(() => db.marketingContent.findFirstOrThrow({
  where: { kind: "NEWSLETTER" }, include: { versions: { orderBy: { version: "desc" }, take: 1 } },
}));
await db.$transaction((tx) =>
  saveContentInTx(tx, user.id, contentInput.parse({
    ...(source.versions[0].payload as object), title: "Beispiel: Sichtbar ins neue Jahr", ownerId: user.id,
  })),
);
// V1-Cockpit: laufende Kampagne, Kunde, Freigabe, geplanter Beitrag, Antwort und Wiedervorlage.
const day = 86400000;
const customer = await db.customer.create({
  data: { name: "Beispiel Architektur AG", status: "ACTIVE" },
}).catch(() => null);
const winter = await db.campaign.create({
  data: {
    title: "Beispiel: Visibility Abo Winter", goal: "Neue Abo-Kunden gewinnen", audience: "Gewerbe und KMU",
    startsAt: new Date(Date.now() - 7 * day), endsAt: new Date(Date.now() + 30 * day), ownerId: user.id,
    ...(customer ? { customerId: customer.id } : {}),
  },
});
await db.marketingContent.update({
  where: { id: post.id },
  data: { status: "IN_REVIEW", title: "Beispiel: Beitrag Wohnraum zur Freigabe" },
});
const social = await db.marketingContent.findFirst({
  where: { studioSeriesId: series.id },
});
if (social)
  await db.marketingContent.update({
    where: { id: social.id },
    data: { scheduledAt: new Date(Date.now() + 2 * day), title: "Beispiel: Einladung Tag der offenen Tür" },
  });
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
const [first, second] = await db.contact.findMany({
  where: { firstName: { in: ["Eva", "Zoë"] } },
  orderBy: { firstName: "asc" },
});
if (first)
  await db.contact.update({ where: { id: first.id }, data: { status: "REPLIED" } });
if (second)
  await db.contact.update({
    where: { id: second.id },
    data: { status: "REPLIED", replyOutcome: "INTERESTED", followUpOn: today },
  });
// «Zuletzt bearbeitet» entsteht aus dem Änderungsprotokoll der angemeldeten Person.
const touched: [string, string, number][] = [
  ["CAMPAIGN_SAVED", winter.id, 1],
  ["CONTENT_SAVED", post.id, 2],
  ...(customer ? ([["CUSTOMER_UPDATED", customer.id, 3]] as [string, string, number][]) : []),
];
for (const [action, entityId, secondsAgo] of touched)
  await db.audit.create({
    data: {
      userId: user.id, action, entityId, detail: { vorschau: true },
      createdAt: new Date(Date.now() - secondsAgo * 1000),
    },
  });
console.log("Beispieldaten der Designvorschau bereit.");
await db.$disconnect();
