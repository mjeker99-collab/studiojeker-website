import { test } from "node:test";
import assert from "node:assert/strict";
import { configureRender } from "./config.mjs";
const environment = () => ({
  DATABASE_URL:
    "postgresql://akquise:synthetic-long-password-12345@private-db/akquise",
  RENDER_EXTERNAL_URL: "https://synthetic-akquise.onrender.com",
  MARTIN_EMAIL: "martin@studiojeker.ch",
  NORA_EMAIL: "nora@studiojeker.ch",
  MAIL_MODE: "disabled",
  ENABLE_EMAIL_SENDING: "false",
  SMTP_CONFIGURATION_CONFIRMED: "false",
});
test("Render uses generated HTTPS origin and production sessions", () => {
  const env = configureRender(environment());
  assert.equal(env.APP_URL, env.RENDER_EXTERNAL_URL);
  assert.equal(env.NODE_ENV, "production");
});
test("explicit canonical origin overrides generated hostname", () => {
  assert.equal(
    configureRender({
      ...environment(),
      APP_URL: "https://akquise.studiojeker.ch",
    }).APP_URL,
    "https://akquise.studiojeker.ch",
  );
});
const smtp = () => ({
  ...environment(),
  MAIL_MODE: "test",
  ENABLE_EMAIL_SENDING: "true",
  SMTP_CONFIGURATION_CONFIRMED: "true",
  SMTP_HOST: "jovinus.metanet.ch",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "njeker@studiojeker.ch",
  SMTP_PASSWORD: "synthetic-not-a-real-secret",
  MAIL_FROM: "njeker@studiojeker.ch",
  TEST_MAIL_RECIPIENTS: "nora@studiojeker.ch",
});
test("Render accepts only a fully configured Metanet test or production mode", () => {
  assert.equal(configureRender(smtp()).MAIL_MODE, "test");
  assert.equal(
    configureRender({ ...smtp(), MAIL_MODE: "production" }).MAIL_MODE,
    "production",
  );
  for (const patch of [
    { MAIL_MODE: "local" },
    { ENABLE_EMAIL_SENDING: "true" },
    { SMTP_CONFIGURATION_CONFIRMED: "true" },
  ])
    assert.throws(() => configureRender({ ...environment(), ...patch }));
  for (const patch of [
    { SMTP_PASSWORD: "" },
    { SMTP_HOST: "other.example.org" },
    { SMTP_SECURE: "" },
    { SMTP_PORT: "" },
    { MAIL_FROM: "other@studiojeker.ch" },
    { TEST_MAIL_RECIPIENTS: "external@example.org" },
  ])
    assert.throws(() => configureRender({ ...smtp(), ...patch }));
});
test("missing/HTTP origins, demo accounts and weak DB credentials fail closed", () => {
  for (const patch of [
    { RENDER_EXTERNAL_URL: undefined },
    { RENDER_EXTERNAL_URL: "http://localhost:3100" },
    { MARTIN_EMAIL: "martin@example.test" },
    { NORA_EMAIL: "martin@studiojeker.ch" },
    { DATABASE_URL: "postgresql://user:password@db/akquise" },
    { ALLOW_SYNTHETIC_SEED: "true" },
  ])
    assert.throws(() => configureRender({ ...environment(), ...patch }));
});

test("sandbox accepts invited testers without production owner emails", async () => {
  const { allowedAccount } = await import("../lib/config.mjs");
  const sandbox = {
    ...environment(),
    STUDIOONE_TEST_SANDBOX: "true",
    DATABASE_URL: "postgresql://test:synthetic-long-password-12345@dpg-dbjgergu01pc73fd9l50-a/studioone_tester_sandbox",
    TEST_ACCESS_CODE: "a".repeat(48),
    MARTIN_EMAIL: "",
    NORA_EMAIL: "",
  };
  const configured = configureRender({ ...sandbox });
  assert.equal(configured.NODE_ENV, "production");
  assert.equal(configured.APP_URL, sandbox.RENDER_EXTERNAL_URL);
  assert.equal(allowedAccount({ name: "KMU Testperson", email: "tester@firma.ch", active: true }, configured), true);
  assert.equal(allowedAccount({ name: "KMU Testperson", email: "tester@example.test", active: true }, configured), false);
  assert.equal(allowedAccount({ name: "KMU Testperson", email: "tester@firma.ch", active: false }, configured), false);
  for (const patch of [
    { TEST_ACCESS_CODE: "kurz" },
    { DATABASE_URL: environment().DATABASE_URL },
    { MAIL_MODE: "production" },
    { ENABLE_EMAIL_SENDING: "true" },
    { SMTP_PASSWORD: "secret" },
    { MAILCHIMP_API_KEY: "key" },
    { GOOGLE_CLIENT_EMAIL: "service@company.ch" },
    { SANITY_API_WRITE_TOKEN: "key" },
    { OPENAI_API_KEY: "key" },
    { SITE_CMS_ALLOW_PUBLISH: "true" },
    { DATABASE_URL: "postgresql://test:synthetic-long-password-12345@dpg-db9lqhe1egvs73fonc10-a/studioone_tester_sandbox_2" },
    { DATABASE_URL: "postgresql://test:synthetic-long-password-12345@dpg-dc8pnl3l550s73ct72i0-a/akquise_ktcn" },
    { DATABASE_URL: "postgresql://test:synthetic-long-password-12345@dpg-dc8pnl3l550s73ct72i0-a/studioone_tester_sandbox_x" },
  ])
    assert.throws(() => configureRender({ ...sandbox, ...patch }));
  // Successor sandbox after the free database expired (SO-Testumgebung, 15.12.2026).
  configureRender({
    ...sandbox,
    DATABASE_URL: "postgresql://test:synthetic-long-password-12345@dpg-dc8pnl3l550s73ct72i0-a/studioone_tester_sandbox_2",
  });
  assert.equal(
    allowedAccount(
      { name: "KMU Testperson", email: "tester@firma.ch", active: true },
      { ...sandbox, NODE_ENV: "production", STUDIOONE_TEST_SANDBOX: "false" },
    ),
    false,
  );
});
