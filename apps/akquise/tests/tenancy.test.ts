import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { validateProduction } from "../lib/config.mjs";
import { getPlan, plans } from "../lib/product/config";
import { defaultLimits } from "../lib/product/limits";
import { emptyKnowledge } from "../lib/customer-knowledge";
import { emptyProfile } from "../lib/tenancy/profile";
import { multiTenant, orgId, runAsTenant, type Tenant } from "../lib/tenancy/context";
import { newTotpSecret, openSecret, sealSecret, totpCode, totpStep, verifyTotp } from "../lib/tenancy/crypto";
import { authorizeRoute } from "../lib/tenancy/roles";
import { companyLabel, sectionAvailable, setWorkspaceCompany } from "../lib/workspace-company";

const key = () => randomBytes(32).toString("hex");
const sandbox = {
  NODE_ENV: "production" as const,
  APP_URL: "https://test-umgebung.onrender.com",
  DATABASE_URL: `postgresql://app:${key()}@127.0.0.1:5499/studioone_tester_sandbox_2`,
  STUDIOONE_MULTI_TENANT: "true",
  STUDIOONE_TEST_SANDBOX: "true",
  TEST_ACCESS_CODE: key(),
  ACCOUNT_ENCRYPTION_KEY: key(),
  MAIL_MODE: "disabled",
  ENABLE_EMAIL_SENDING: "false",
  SMTP_CONFIGURATION_CONFIRMED: "false",
  CONTENT_AI_ENABLED: "true",
  AI_TEXT_PROVIDER: "simulated",
};
const tenant = (organizationId: string, role: Tenant["role"]): Tenant => ({
  organizationId,
  name: organizationId,
  plan: "business",
  role,
  knowledge: emptyKnowledge,
  profile: emptyProfile,
  integrations: {},
  subscription: { state: "ACTIVE", trialEndsAt: null, endsAt: null },
  limits: defaultLimits,
  mail: null,
});

test("Mandantenbetrieb startet nur in der isolierten Testumgebung", () => {
  assert.doesNotThrow(() => validateProduction(sandbox));
  assert.throws(() => validateProduction({ ...sandbox, STUDIOONE_TEST_SANDBOX: "false" }), /nicht freigegeben/);
  assert.throws(() => validateProduction({ ...sandbox, ACCOUNT_ENCRYPTION_KEY: "" }), /ACCOUNT_ENCRYPTION_KEY/);
  assert.throws(() => validateProduction({ ...sandbox, AI_TEXT_PROVIDER: "anthropic" }), /externen Aktionen/);
  assert.throws(() => validateProduction({ ...sandbox, ANTHROPIC_API_KEY: "x" }), /ANTHROPIC_API_KEY/);
  assert.throws(() => validateProduction({ ...sandbox, MAIL_MODE: "production" }), /Versand/);
  assert.throws(
    () => validateProduction({ ...sandbox, DATABASE_URL: sandbox.DATABASE_URL.replace("_tester_sandbox_2", "") }),
    /Testdatenbank/,
  );
});
test("Standard bleibt die bestehende Einzelinstallation", () => {
  assert.equal(multiTenant({}), false);
  assert.equal(orgId(), "studiojeker");
  setWorkspaceCompany(null);
  assert.equal(companyLabel(), "Studiojeker");
  assert.ok(sectionAvailable("Newsletter"));
  assert.doesNotThrow(() => authorizeRoute("POST", "send"));
});
test("Ohne Firma gibt es im Mandantenbetrieb keinen Zugriff", async () => {
  process.env.STUDIOONE_MULTI_TENANT = "true";
  try {
    assert.throws(() => orgId());
    assert.equal(await runAsTenant(tenant("a", "MEMBER"), async () => orgId()), "a");
    assert.throws(() => orgId());
  } finally {
    delete process.env.STUDIOONE_MULTI_TENANT;
  }
});
test("Rollen: Mitarbeit löst nichts nach aussen aus, Studiojeker-Bereiche bleiben zu", async () => {
  process.env.STUDIOONE_MULTI_TENANT = "true";
  try {
    await runAsTenant(tenant("a", "MEMBER"), async () => {
      assert.throws(() => authorizeRoute("POST", "send"), /Firmen-Administration/);
      assert.throws(() => authorizeRoute("GET", "site-cms/overview"), /nicht verfügbar/);
      assert.doesNotThrow(() => authorizeRoute("POST", "drafts"));
    });
    await runAsTenant(tenant("a", "ORG_ADMIN"), async () => {
      assert.doesNotThrow(() => authorizeRoute("POST", "send"));
      assert.throws(() => authorizeRoute("POST", "lead-research/run"), /nicht verfügbar/);
    });
    await runAsTenant(tenant("studiojeker", "ORG_ADMIN"), async () =>
      assert.doesNotThrow(() => authorizeRoute("GET", "site-cms/overview")),
    );
  } finally {
    delete process.env.STUDIOONE_MULTI_TENANT;
  }
});
test("Zugangsdaten sind verschlüsselt und an ihre Firma gebunden", () => {
  process.env.ACCOUNT_ENCRYPTION_KEY = key();
  const sealed = sealSecret("geheim", "integration:a:MAILCHIMP");
  assert.ok(!sealed.includes("geheim"));
  assert.equal(openSecret(sealed, "integration:a:MAILCHIMP"), "geheim");
  assert.throws(() => openSecret(sealed, "integration:b:MAILCHIMP"));
  delete process.env.ACCOUNT_ENCRYPTION_KEY;
});
test("Einmalcodes gelten einmal und nur im aktuellen Zeitfenster", () => {
  const secret = newTotpSecret();
  const step = totpStep();
  assert.ok(verifyTotp(secret, totpCode(secret, step), null));
  assert.ok(!verifyTotp(secret, totpCode(secret, step), step + 1));
  assert.ok(!verifyTotp(secret, totpCode(secret, step - 10), null));
});
test("Abos: Benutzerlimit kommt aus der zentralen Konfiguration", () => {
  assert.deepEqual(plans.map((p) => [p.id, getPlan(p.id).users]), [["start", 1], ["business", 3], ["pro", 10]]);
});
test("Migration ist rein ergänzend, die Trennung wird getrennt eingeschaltet", () => {
  const sql = readFileSync("prisma/migrations/20261223090000_tenancy_expand/migration.sql", "utf8");
  assert.doesNotMatch(sql, /DROP (TABLE|COLUMN|INDEX|CONSTRAINT)|ROW LEVEL SECURITY|DELETE FROM|TRUNCATE/i);
  assert.ok(existsSync("prisma/tenancy/activate.sql") && existsSync("prisma/tenancy/deactivate.sql"));
});
