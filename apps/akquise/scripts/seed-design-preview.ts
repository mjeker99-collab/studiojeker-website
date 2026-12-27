// Nur Designvorschau: erfundene Person, Kontakte und Inhalte.
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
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
const picture = (from: string, to: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><path d="M0 640 320 360l220 200 260-300 400 380v160H0z" fill="#101519" opacity=".55"/></svg>`)).png().toBuffer();
const image = await storeAsset(user.id, await picture("#00c5e8", "#f3d9a4"), "Beispielbild Werkstatt.png", "ORIGINAL");
await storeAsset(user.id, await picture("#e07a5f", "#3d405b"), "Beispielbild Baustelle.png", "ORIGINAL");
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
    ...(source.versions[0].payload as object), title: "Beispiel: Newsletter Januar", ownerId: user.id,
  })),
);
console.log("Beispieldaten der Designvorschau bereit.");
await db.$disconnect();
