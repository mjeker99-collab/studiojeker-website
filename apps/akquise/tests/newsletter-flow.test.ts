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
