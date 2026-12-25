import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chf,
  features,
  getPlan,
  planFeatures,
  plans,
} from "../lib/product/config";
import { demoTasks } from "../lib/product/demo";
import { fieldError, signupSteps } from "../lib/product/signup";
import {
  assertProductPreview,
  productOnlyRewrites,
  productSiteEnabled,
} from "../lib/product/site.mjs";

test("Abos entsprechen dem Auftrag und enthalten die kleineren Abos", () => {
  assert.deepEqual(
    plans.map((p) => [p.id, p.monthlyChf, p.setupChf, p.users]),
    [
      ["start", 49, 290, 1],
      ["business", 119, 590, 3],
      ["pro", 249, 990, 10],
    ],
  );
  assert.deepEqual(
    plans.filter((p) => p.recommended).map((p) => p.id),
    ["business"],
  );
  for (const plan of plans) {
    const keys = planFeatures(plan);
    assert.equal(new Set(keys).size, keys.length);
    if (plan.includes)
      for (const key of planFeatures(getPlan(plan.includes)))
        assert.ok(keys.includes(key));
  }
});
test("Unbekannte Abos fallen auf die Empfehlung zurück", () => {
  assert.equal(getPlan("<script>").id, "business");
  assert.equal(getPlan(undefined).id, "business");
});
test("Beträge in Schweizer Schreibweise", () => {
  assert.equal(chf(49), "CHF 49");
  assert.equal(chf(1590), "CHF 1’590");
});
test("Nicht verfügbare Funktionen sind als solche bezeichnet", () => {
  for (const key of ["newsletter", "research", "websiteAi", "video", "brands", "approvals", "support"] as const)
    assert.equal(features[key].customer, "unavailable");
  for (const key of ["acquisition", "texts", "images"] as const) assert.equal(features[key].customer, "simulated");
  for (const plan of plans) assert.equal(plan.monthlyCredits, null);
});
test("Produktwebsite ist ohne ausdrücklichen Schalter aus", () => {
  assert.equal(productSiteEnabled({}), false);
  assert.equal(productSiteEnabled({ PRODUCT_SITE_ENABLED: "1" }), false);
  assert.equal(productSiteEnabled({ PRODUCT_SITE_ENABLED: "true" }), true);
  assert.equal(productSiteEnabled({ PRODUCT_SITE_ONLY: "true" }), true);
});
test("Produktvorschau verweigert Zugangsdaten der Anwendung", () => {
  assert.throws(() => assertProductPreview({}));
  assert.doesNotThrow(() =>
    assertProductPreview({ PRODUCT_SITE_ONLY: "true" }),
  );
  for (const key of [
    "DATABASE_URL",
    "MIGRATION_DATABASE_URL",
    "SMTP_PASSWORD",
    "ANTHROPIC_API_KEY",
    "STRIPE_SECRET_KEY",
  ])
    assert.throws(
      () => assertProductPreview({ PRODUCT_SITE_ONLY: "true", [key]: "x" }),
      new RegExp(key),
    );
  assert.equal(productOnlyRewrites.length, 1);
});
test("Eingaben der Registrierung werden geprüft", () => {
  assert.equal(signupSteps.length, 9);
  const email = signupSteps
    .flatMap((s) => s.fields)
    .find((f) => f.name === "email")!;
  assert.ok(fieldError(email, ""));
  assert.ok(fieldError(email, "petra"));
  assert.equal(fieldError(email, "petra@example.com"), "");
});
test("Produktwebsite sendet nichts und verspricht keine unbegrenzte Nutzung", () => {
  for (const file of [
    "app/produkt/demo/Demo.tsx",
    "app/produkt/registrierung/Signup.tsx",
    "app/produkt/kundenbereich/Account.tsx",
    "app/produkt/useTabDraft.ts",
  ])
    assert.doesNotMatch(
      readFileSync(file, "utf8"),
      /fetch\(|XMLHttpRequest|sendBeacon|localStorage/,
    );
  for (const task of demoTasks)
    assert.match(task.channel + task.prepared.join(), /fiktiv|Instagram/);
});
