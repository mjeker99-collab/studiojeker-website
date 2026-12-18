import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const url = new URL(process.env.DATABASE_URL!);
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("Nur lokale Testdatenbank.");
const schema = "newsletter_chat_" + randomBytes(6).toString("hex");
url.searchParams.set("schema", schema);
process.env.DATABASE_URL = url.toString();
process.env.MARTIN_EMAIL = "martin@example.test";
const { db } = await import("../../lib/db");
const { saveContent } = await import("../../lib/hub/workflow");
const { contentInput } = await import("../../lib/hub/input");
const { newsletterSession, applyNewsletterJob } = await import("../../lib/hub/newsletter-chat");
const { newsletterDefaults, newsletterText, getNewsletterTemplate } = await import("../../lib/hub/newsletter-template");
let actor: string;
before(async () => {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, NODE_TEST_CONTEXT: undefined }, stdio: "pipe", timeout: 60000,
  });
  actor = (await db.user.create({ data: { name: "Martin", email: "martin@example.test", passwordHash: "unused" } })).id;
  await db.studioOrganization.upsert({ where: { id: "studiojeker" }, create: { id: "studiojeker", name: "Test", brand: {} }, update: {} });
});
after(async () => {
  await db.$disconnect();
  const cleanup = new PrismaClient({ datasourceUrl: url.toString() });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  await cleanup.$disconnect();
});

async function fixture() {
  const newsletter = newsletterDefaults("newsletter-02");
  const payload = contentInput.parse({ kind: "NEWSLETTER", title: "Dialogtest", ownerId: actor,
    campaignId: null, scheduledAt: null, subject: "Alt", preheader: "", audience: "Test",
    body: newsletterText(newsletter), newsletter, variants: [] });
  const content = await saveContent(actor, payload);
  const sessions = await Promise.all([newsletterSession(actor, { id: content.id, version: 1 }), newsletterSession(actor, { id: content.id, version: 1 })]);
  assert.equal(sessions[0].seriesId, sessions[1].seriesId);
  assert.equal(await db.marketingContent.count({ where: { studioSeriesId: sessions[0].seriesId } }), 1);
  const key = getNewsletterTemplate(newsletter.templateId).slots.find((s) => !s.special && s.kind === "text")!.key;
  const job = await db.studioJob.create({ data: {
    seriesId: sessions[0].seriesId, userId: actor, kind: "CHAT", status: "SUCCEEDED",
    requestKey: randomBytes(16).toString("hex"), model: "synthetic", reserveUsd: 0,
    input: { request: { newsletterEdit: { id: content.id, version: 1 } } },
    result: { reply: JSON.stringify({ reply: "Angepasst", subject: "Neu", preheader: null, changes: [{ key, value: "Neue Headline" }] }) },
  } });
  return { content, payload, job, key };
}

test("newsletter dialogue persists, applies once, and keeps old versions without publishing", async () => {
  const { content, job, key } = await fixture();
  await assert.rejects(() => applyNewsletterJob("unknown-user", job.id), /Keine Berechtigung/);
  await applyNewsletterJob(actor, job.id);
  await applyNewsletterJob(actor, job.id);
  const current = await db.marketingContent.findUniqueOrThrow({ where: { id: content.id }, include: { versions: { orderBy: { version: "desc" } }, publications: true } });
  assert.equal(current.version, 2);
  assert.equal(current.status, "DRAFT");
  assert.equal(current.publications.length, 0);
  assert.equal(current.versions.length, 2);
  assert.equal(contentInput.parse(current.versions[0].payload).newsletter!.fields[key], "Neue Headline");
  assert.equal(contentInput.parse(current.versions[1].payload).subject, "Alt");
});

test("a late Claude reply merges: the user's newer edits stay, other AI changes apply", async () => {
  const { content, payload, job, key } = await fixture();
  await saveContent(actor, { ...payload, subject: "Manuell geändert" }, content.id, 1);
  const result = await applyNewsletterJob(actor, job.id);
  assert.equal(result.changed, true);
  assert.deepEqual(result.conflicts, ["Betreff"]);
  const latest = await db.marketingContent.findUniqueOrThrow({ where: { id: content.id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  assert.equal(latest.version, 3);
  const stored = contentInput.parse(latest.versions[0].payload);
  assert.equal(stored.subject, "Manuell geändert");
  assert.equal(stored.newsletter!.fields[key], "Neue Headline");
  // Repeating is safe and creates no further version.
  const again = await applyNewsletterJob(actor, job.id);
  assert.equal(again.repeated, true);
  assert.equal((await db.marketingContent.findUniqueOrThrow({ where: { id: content.id } })).version, 3);
  // On request, the AI text replaces the conflicting field.
  await applyNewsletterJob(actor, job.id, { preferAi: true });
  const preferred = await db.marketingContent.findUniqueOrThrow({ where: { id: content.id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  assert.equal(contentInput.parse(preferred.versions[0].payload).subject, "Neu");
});

test("an invented image does not block the text change", async () => {
  const { content, job, key } = await fixture();
  const image = getNewsletterTemplate("newsletter-02").slots.find((s) => !s.special && s.kind === "image")!;
  await db.studioJob.update({ where: { id: job.id }, data: { result: { reply: JSON.stringify({
    reply: "Weihnachten", subject: "Frohe Festtage", preheader: null,
    changes: [{ key, value: "Frohe Weihnachten" }, { key: image.key, value: "https://www.studiojeker.ch/images/erfunden.jpg" }],
  }) } } });
  const result = await applyNewsletterJob(actor, job.id);
  assert.equal(result.changed, true);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0].reason, "IMAGE");
  const latest = await db.marketingContent.findUniqueOrThrow({ where: { id: content.id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  const stored = contentInput.parse(latest.versions[0].payload);
  assert.equal(stored.newsletter!.fields[key], "Frohe Weihnachten");
  assert.equal(stored.subject, "Frohe Festtage");
  assert.equal(stored.newsletter!.fields[image.key], newsletterDefaults("newsletter-02").fields[image.key]);
});

test("an AI answer can hide an outdated section; footer and first block stay", async () => {
  const { content, job } = await fixture();
  const { hideableSections, renderNewsletter } = await import("../../lib/hub/newsletter-template");
  const sections = hideableSections("newsletter-02");
  await db.studioJob.update({ where: { id: job.id }, data: { result: { reply: JSON.stringify({
    reply: "Abschnitt entfernt", subject: null, preheader: null, changes: [],
    hideSections: [sections[sections.length - 2].id, "unbekannt"], showSections: [], suggestions: [], title: null,
  }) } } });
  await applyNewsletterJob(actor, job.id);
  const latest = await db.marketingContent.findUniqueOrThrow({ where: { id: content.id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
  const stored = contentInput.parse(latest.versions[0].payload);
  assert.deepEqual(stored.newsletter!.hidden, [sections[sections.length - 2].id]);
  const html = renderNewsletter({ subject: stored.subject, preheader: stored.preheader, newsletter: stored.newsletter! });
  assert.ok(html.length < getNewsletterTemplate("newsletter-02").html.length);
  assert.match(html, /sj-footer-details/);
});

test("saving the same draft twice creates no new version; empty subject saves but cannot be approved", async () => {
  const { content, payload } = await fixture();
  await saveContent(actor, payload, content.id, 1);
  assert.equal((await db.marketingContent.findUniqueOrThrow({ where: { id: content.id } })).version, 1);
  await saveContent(actor, { ...payload, subject: "" }, content.id, 1);
  const { reviewContent } = await import("../../lib/hub/workflow");
  await assert.rejects(() => reviewContent(actor, content.id, 2, "APPROVED", true), /Betreff/);
});
