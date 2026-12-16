import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newsletterChecks, newsletterStage } from "../lib/hub/newsletter-flow";
import { regionLabel, slotLabels } from "../lib/hub/newsletter-labels";
import { getNewsletterTemplate, newsletterDefaults, newsletterLibrary } from "../lib/hub/newsletter-template";

test("status follows the current version only", () => {
  assert.equal(newsletterStage({ status: "DRAFT", version: 2 }), "DRAFT");
  assert.equal(newsletterStage({ status: "IN_REVIEW", version: 2 }), "DRAFT");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2 }), "READY");
  assert.equal(newsletterStage({ status: "DONE", version: 2 }), "READY");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2, mailchimpTransfers: [{ version: 2, status: "DRAFT" }] }), "MAILCHIMP");
  // An older transfer does not mark a newer version as transferred.
  assert.equal(newsletterStage({ status: "DRAFT", version: 3, mailchimpTransfers: [{ version: 2, status: "DRAFT" }] }), "DRAFT");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2, mailchimpTransfers: [{ version: 2, status: "UNKNOWN" }] }), "READY");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2, archivedAt: new Date() }), "TRASH");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2, mailchimpTransfers: [{ version: 2, status: "SCHEDULED" }] }), "SCHEDULED");
  assert.equal(newsletterStage({ status: "APPROVED", version: 2, mailchimpTransfers: [{ version: 2, status: "SENDING" }] }), "UNCLEAR");
  assert.equal(newsletterStage({ status: "DRAFT", version: 3, mailchimpTransfers: [{ version: 2, status: "SCHEDULED" }] }), "SCHEDULED");
  // Sent stays sent, even if someone edits afterwards.
  assert.equal(newsletterStage({ status: "DRAFT", version: 3, mailchimpTransfers: [{ version: 2, status: "SENT" }] }), "SENT");
});

test("every template field gets a unique everyday label", () => {
  for (const template of newsletterLibrary) {
    const slots = template.slots.filter((s) => !s.special);
    const labels = Object.values(slotLabels(slots));
    assert.equal(new Set(labels).size, labels.length, template.id);
    for (const label of labels) {
      assert.doesNotMatch(label, /promo_|\.link\.|\.text\./, label);
    }
  }
  assert.equal(regionLabel("Hero"), "Titelbereich");
  assert.equal(regionLabel("promo_cta"), "Aktion · Knopf");
});

test("checks pass for complete templates and name broken fields", () => {
  const template = getNewsletterTemplate("master-v7");
  const newsletter = newsletterDefaults("master-v7");
  const ok = newsletterChecks({ subject: template.subject, preheader: template.preheader, body: "x", newsletter });
  assert.ok(ok.every((c) => c.ok), JSON.stringify(ok));
  const link = template.slots.find((s) => !s.special && s.kind === "link")!;
  const text = template.slots.find((s) => !s.special && s.kind === "text")!;
  const broken = newsletterChecks({
    subject: "", preheader: "Vorschau", body: "x",
    newsletter: { ...newsletter, fields: { ...newsletter.fields, [link.key]: "http://unsicher.test", [text.key]: "[Platzhalter]" } },
  });
  assert.equal(broken.find((c) => c.label === "Betreff ausgefüllt")?.ok, false);
  const links = broken.find((c) => c.label.startsWith("Bilder und Links"))!;
  assert.equal(links.ok, false);
  assert.match(links.fields!.join(), /Titelbereich/);
  assert.equal(broken.find((c) => c.label === "Keine Platzhalter im Text")?.ok, false);
  const plain = newsletterChecks({ subject: "Betreff", preheader: "Vorschau", body: "" });
  assert.equal(plain.find((c) => c.label === "Inhalt ausgefüllt")?.ok, false);
});

test("newsletter area keeps one primary step action and no technical terms", () => {
  const source = readFileSync(new URL("../app/newsletter/NewsletterArea.tsx", import.meta.url), "utf8");
  for (const term of ["Aus GitHub", "Preheader", "Mailchimp-Audience", "Audience wählen", "Mit GPT", "Redaktionell erledigt", "Ablehnen"])
    assert.ok(!source.includes(term), term);
  for (const label of ["Neuer Newsletter", "Weiter zur Prüfung", "Als bereit markieren", "Entwurf in Mailchimp anlegen"])
    assert.ok(source.includes(label), label);
  const assistant = readFileSync(new URL("../app/newsletter/NewsletterWorkspace.tsx", import.meta.url), "utf8");
  assert.ok(!/>[^<{]*GPT/.test(assistant), "KI-Assistent ohne Anbieter-Namen");
});

test("KMU-Videos newsletter is available as a lossless template", async () => {
  const { renderNewsletter } = await import("../lib/hub/newsletter-template");
  const id = "newsletter-kmu-videos-20261203";
  const template = getNewsletterTemplate(id);
  const newsletter = newsletterDefaults(id);
  assert.equal(renderNewsletter({ subject: template.subject, preheader: template.preheader, newsletter }), template.html);
  assert.ok(newsletterChecks({ subject: template.subject, preheader: template.preheader, body: "x", newsletter }).every((c) => c.ok));
  const labels = Object.values(slotLabels(template.slots.filter((s) => !s.special)));
  for (const label of labels) assert.doesNotMatch(label, /_/, label);
  assert.match(template.html, /CHF&nbsp;1’590/);
});

test("sending times: Swiss local time and Mailchimp quarter hours", async () => {
  const { zurichToUtc, validScheduleTime } = await import("../lib/hub/newsletter-flow");
  assert.equal(zurichToUtc("2026-12-09", "09:00")?.toISOString(), "2026-12-09T08:00:00.000Z"); // winter UTC+1
  assert.equal(zurichToUtc("2027-07-01", "09:15")?.toISOString(), "2027-07-01T07:15:00.000Z"); // summer UTC+2
  const now = new Date("2026-12-05T12:00:00Z");
  assert.ok(validScheduleTime("2026-12-05T12:15:00Z", now));
  assert.equal(validScheduleTime("2026-12-05T12:10:00Z", now), null); // not a quarter hour
  assert.equal(validScheduleTime("2026-12-05T12:00:00Z", now), null); // too soon
  assert.equal(validScheduleTime("2028-12-05T12:00:00Z", now), null); // too far
  assert.equal(validScheduleTime("", now), null);
});

test("sending is guarded on the server", () => {
  const source = readFileSync(new URL("../lib/hub/mailchimp.ts", import.meta.url), "utf8");
  for (const guard of ["MAILCHIMP_SENDING_ENABLED", "testedAt", "confirmedRecipients", "approvedContent", "status: \"SENDING\"", "/actions/unschedule"])
    assert.ok(source.includes(guard), guard);
  const api = readFileSync(new URL("../lib/hub/api.ts", import.meta.url), "utf8");
  assert.match(api, /confirmed: z\.literal\(true\)/);
});

test("sections can be hidden: rendering, checks and protected blocks", async () => {
  const { hideableSections, newsletterSections, renderNewsletter, newsletterSnapshot } = await import("../lib/hub/newsletter-template");
  const id = "newsletter-kmu-videos-20261203";
  const template = getNewsletterTemplate(id);
  const offers = hideableSections(id).find((s) => s.label.startsWith("Angebote"))!;
  const newsletter = { ...newsletterDefaults(id), hidden: [offers.id] };
  const html = renderNewsletter({ subject: template.subject, preheader: template.preheader, newsletter });
  assert.doesNotMatch(html, /1’590|CHF&nbsp;1/);
  assert.match(html, /sj-footer|footer/i);
  assert.equal((html.match(/<tr\b/gi) || []).length, (html.match(/<\/tr>/gi) || []).length);
  // Hidden prices are no longer checked; the first block (issue line) cannot be hidden.
  assert.ok(newsletterChecks({ subject: "S", preheader: "P", body: "x", newsletter }).every((c) => c.ok));
  assert.equal(newsletterSnapshot.safeParse({ ...newsletterDefaults(id), hidden: [newsletterSections(id)[0].id] }).success, false);
  assert.equal(newsletterSnapshot.safeParse({ ...newsletterDefaults(id), hidden: ["erfunden"] }).success, false);
  // Without hidden sections the output stays byte-identical.
  assert.equal(renderNewsletter({ subject: template.subject, preheader: template.preheader, newsletter: newsletterDefaults(id) }), template.html);
});

test("manual edits are protected from AI rewrites unless named in the request", async () => {
  const { manualNewsletterKeys, releaseNamed, mergeNewsletterEdit } = await import("../lib/hub/newsletter-edit");
  const { contentInput } = await import("../lib/hub/input");
  const id = "newsletter-kmu-videos-20261203";
  const n = newsletterDefaults(id);
  const v1 = contentInput.parse({ kind: "NEWSLETTER", title: "Kopie", ownerId: "u", campaignId: null, scheduledAt: null,
    subject: "Alt", preheader: "Alt", body: "x", audience: "a", variants: [], newsletter: n });
  const v2 = { ...v1, subject: "MERRY-XMAS", newsletter: { ...n, fields: { ...n.fields, "meta_left.text.1": "MERRY X-MAS" } } };
  const v3 = { ...v2, newsletter: { ...v2.newsletter, fields: { ...v2.newsletter.fields, "hero_headline.text.1": "KI-Headline" } } };
  // v3 was written by the AI: its headline is not a manual edit.
  const manual = manualNewsletterKeys([{ version: 1, payload: v1 }, { version: 2, payload: v2 }, { version: 3, payload: v3 }], new Set([3]));
  assert.deepEqual([...manual].sort(), ["meta_left.text.1", "subject"]);
  const reply = { reply: "x", subject: "Frohe Festtage", preheader: null,
    changes: [{ key: "meta_left.text.1", value: "WEIHNACHTEN" }, { key: "hero_headline.text.1", value: "Neue Headline" }] };
  const kept = mergeNewsletterEdit({ base: v3, current: v3, raw: reply, manual });
  assert.equal(kept.next.subject, "MERRY-XMAS");
  assert.equal(kept.next.newsletter!.fields["meta_left.text.1"], "MERRY X-MAS");
  assert.equal(kept.next.newsletter!.fields["hero_headline.text.1"], "Neue Headline");
  assert.equal(kept.conflicts.length, 2);
  const regionOf = (key: string) => key.startsWith("meta_left") ? ["Kopfzeile"] : [];
  const released = releaseNamed(manual, "Ändere den Betreff auf Frohe Festtage", regionOf);
  assert.deepEqual([...released], ["meta_left.text.1"]);
  assert.equal(mergeNewsletterEdit({ base: v3, current: v3, raw: reply, manual: released }).next.subject, "Frohe Festtage");
  // «KI-Fassung übernehmen» overrides the protection.
  assert.equal(mergeNewsletterEdit({ base: v3, current: v3, raw: reply, manual, preferAi: true }).next.subject, "Frohe Festtage");
});
