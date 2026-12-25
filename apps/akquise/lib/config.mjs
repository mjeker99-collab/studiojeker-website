import { multiTenant } from "./tenancy/mode.mjs";
// Shared by the Next.js server and the production entrypoint. Never import in client components.
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const synthetic = (value) =>
  /(^|[.@])(example|test|invalid|localhost)([.@]|$)/i.test(value);
export function flag(value, fallback = false) {
  if (value === undefined || value === "") return fallback;
  if (value !== "true" && value !== "false")
    throw new Error("Boolean-Konfiguration muss true oder false sein.");
  return value === "true";
}
export function appOrigin(env = process.env) {
  const value =
    env.APP_URL ||
    (env.NODE_ENV !== "production" ? "http://localhost:3100" : "");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("APP_URL fehlt oder ist ungültig.");
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error("APP_URL muss ein reiner HTTP(S)-Origin sein.");
  if (
    env.NODE_ENV === "production" &&
    (url.protocol !== "https:" ||
      ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname))
  )
    throw new Error("Produktion benötigt eine eigene HTTPS-Adresse.");
  return url.origin;
}
export function isolatedTestEnvironment(env = process.env) {
  return env.STUDIOONE_TEST_SANDBOX === "true";
}
/**
 * Pilotnachweis: eigene, leere Datenbank mit echter KI und echtem Versand, aber
 * nur an ausdrücklich freigegebene eigene Testadressen. Nie Produktion.
 */
export function pilotProof(env = process.env) {
  return env.STUDIOONE_PILOT === "true" && !isolatedTestEnvironment(env);
}
/** @param {string} address «test+anna@firma.ch» gehört zum Postfach «test@firma.ch». */
export function pilotRecipient(address, env = process.env) {
  const box = address.trim().toLowerCase().replace(/\+[^@]*@/, "@");
  return pilotRecipients(env).includes(box);
}
const pilotRecipients = (env) =>
  (env.PILOT_RECIPIENTS || "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
/** Zugangsdaten der produktiven Installation haben hier nichts zu suchen. */
const productionOnly = [
  "SMTP_PASSWORD", "MAILCHIMP_API_KEY", "GOOGLE_CLIENT_EMAIL", "GOOGLE_PRIVATE_KEY", "GOOGLE_SHEET_ID",
  "DRIVE_CLIENT_ID", "DRIVE_CLIENT_SECRET", "SANITY_API_WRITE_TOKEN", "SANITY_API_READ_TOKEN",
  "INTERNAL_CONTACT_SYNC_TOKEN", "CHATGPT_CONNECTOR_TOKEN", "CHATGPT_CONNECTOR_WRITE_TOKEN",
  "STUDIO_S3_ACCESS_KEY_ID", "STUDIO_S3_SECRET_ACCESS_KEY", "SOCIAL_TOKEN_ENCRYPTION_KEY",
  "META_CLIENT_ID", "META_CLIENT_SECRET", "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET",
  "SOCIAL_META_APP_SECRET", "SOCIAL_LINKEDIN_CLIENT_SECRET",
];
/** Liste der offenen Punkte, ohne Werte. Leer = startbereit. */
export function pilotProblems(env = process.env) {
  const problems = [];
  const need = (ok, name, hint) => ok || problems.push({ name, hint });
  const cap = Number(env.AI_MONTHLY_CAP_USD);
  need(env.AI_TEXT_PROVIDER === "anthropic" && env.ANTHROPIC_API_KEY, "ANTHROPIC_API_KEY", "Eigener KI-Schlüssel nur für diesen Nachweis");
  need(cap > 0 && cap <= 50, "AI_MONTHLY_CAP_USD", "Kostenlimit in USD, höchstens 50");
  const boxes = pilotRecipients(env);
  need(boxes.length > 0 && boxes.length <= 5 && boxes.every((v) => emailPattern.test(v) && !v.includes("*") && !v.includes("+") && !synthetic(v.slice(v.indexOf("@")))),
    "PILOT_RECIPIENTS", "Eigene Testpostfächer, durch Komma getrennt, höchstens 5");
  need(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(env.ACCOUNT_SMTP_HOST || ""), "ACCOUNT_SMTP_HOST", "Mailserver des Testpostfachs");
  need(["465", "587"].includes(env.ACCOUNT_SMTP_PORT || ""), "ACCOUNT_SMTP_PORT", "465 oder 587");
  need(env.ACCOUNT_SMTP_USER, "ACCOUNT_SMTP_USER", "Benutzername des Testpostfachs");
  need(env.ACCOUNT_SMTP_PASSWORD, "ACCOUNT_SMTP_PASSWORD", "Passwort des Testpostfachs");
  need(emailPattern.test(env.ACCOUNT_MAIL_FROM || "") && !/@(.+\.)?studiojeker\.ch$/i.test(env.ACCOUNT_MAIL_FROM || ""),
    "ACCOUNT_MAIL_FROM", "Absender der Kontomails, nicht @studiojeker.ch");
  for (const key of productionOnly) need(!env[key], key, "Gehört zur Produktion und muss hier entfernt werden");
  return problems;
}
export function allowedAccount(user, env = process.env) {
  // Mandantenbetrieb: Firma, Rolle und Status entscheiden, keine feste Namensliste.
  if (multiTenant(env)) return user.active !== false;
  if (env.NODE_ENV !== "production") return true;
  if (isolatedTestEnvironment(env))
    return Boolean(user.active && emailPattern.test(user.email) && !synthetic(user.email));
  const email =
    user.name === "Martin Jeker"
      ? env.MARTIN_EMAIL
      : user.name === "Nora Jeker"
        ? env.NORA_EMAIL
        : undefined;
  return Boolean(
    email &&
    user.email === email.trim().toLowerCase() &&
    !synthetic(user.email),
  );
}
// Render Postgres «studiojeker-akquise-db» (production).
const PRODUCTION_DATABASE_HOST = "dpg-db9lqhe1egvs73fonc10-a";
export function validateProduction(env = process.env) {
  appOrigin(env);
  if (multiTenant(env)) {
    // Phase B: Kundenkonten laufen ausschliesslich in der isolierten Testumgebung.
    if (!isolatedTestEnvironment(env) && !pilotProof(env))
      throw new Error("Mandantenbetrieb ist für die Produktion noch nicht freigegeben.");
    if (pilotProof(env)) {
      const open = pilotProblems(env);
      if (open.length) throw new Error(`Pilotnachweis unvollständig: ${open.map((p) => p.name).join(", ")}`);
    }
    if (!/^[a-f0-9]{64}$/i.test(env.ACCOUNT_ENCRYPTION_KEY || ""))
      throw new Error("ACCOUNT_ENCRYPTION_KEY (64 Hexzeichen) fehlt.");
  }
  let database;
  try {
    database = new URL(env.DATABASE_URL || "");
  } catch {
    throw new Error("DATABASE_URL fehlt oder ist ungültig.");
  }
  if (
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !database.password ||
    decodeURIComponent(database.password).length < 20 ||
    /(local_only_change_me|change_me|changeme|replace_with|^password$)/i.test(
      decodeURIComponent(database.password),
    )
  )
    throw new Error(
      "PostgreSQL benötigt eine individuelle DATABASE_URL mit sicherem Passwort.",
    );
  if (isolatedTestEnvironment(env)) {
    // Pin the sandbox database identity: only a dedicated studioone_tester_sandbox
    // database (free Render databases expire, so a numbered successor is allowed)
    // and never the production database host.
    if (!/^\/studioone_tester_sandbox(_\d+)?$/.test(database.pathname) ||
        database.hostname.startsWith(PRODUCTION_DATABASE_HOST))
      throw new Error("Testumgebung benötigt die separate StudioONE-Testdatenbank.");
    // A test deployment must have a separate, empty database and no live integrations.
    if (!env.TEST_ACCESS_CODE || env.TEST_ACCESS_CODE.length < 32)
      throw new Error("Testumgebung benötigt einen geheimen Einladungscode.");
    if (
      env.MAIL_MODE !== "disabled" ||
      env.ENABLE_EMAIL_SENDING !== "false" ||
      env.SMTP_CONFIGURATION_CONFIRMED !== "false" ||
      env.CUSTOMER_MAIL_SENDING === "true"
    )
      throw new Error("In der Testumgebung ist jeder Versand deaktiviert.");
    for (const key of [
      "SMTP_PASSWORD", "MAILCHIMP_API_KEY", "GOOGLE_CLIENT_EMAIL",
      "GOOGLE_PRIVATE_KEY", "GOOGLE_SHEET_ID", "DRIVE_CLIENT_ID",
      "DRIVE_CLIENT_SECRET", "SANITY_API_WRITE_TOKEN", "SANITY_API_READ_TOKEN",
      "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "INTERNAL_CONTACT_SYNC_TOKEN", "CHATGPT_CONNECTOR_TOKEN",
      "CHATGPT_CONNECTOR_WRITE_TOKEN", "STUDIO_S3_ACCESS_KEY_ID",
      "STUDIO_S3_SECRET_ACCESS_KEY", "SOCIAL_META_APP_SECRET",
      "SOCIAL_LINKEDIN_CLIENT_SECRET",
      "META_CLIENT_ID", "META_CLIENT_SECRET",
      "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET",
      "SOCIAL_TOKEN_ENCRYPTION_KEY",
    ]) {
      if (env[key]) throw new Error(`Testumgebung darf ${key} nicht verbinden.`);
    }
    // Simulierte Antworten rufen keinen Anbieter auf.
    if ((env.CONTENT_AI_ENABLED === "true" && env.AI_TEXT_PROVIDER !== "simulated") || env.SITE_CMS_ALLOW_PUBLISH === "true")
      throw new Error("Testumgebung darf keine externen Aktionen erlauben.");
  } else if (multiTenant(env)) {
    if (!/^\/studioone_pilot(_\d+)?$/.test(database.pathname) || database.hostname.startsWith(PRODUCTION_DATABASE_HOST))
      throw new Error("Der Pilotnachweis benötigt seine eigene Datenbank.");
    if (env.MAIL_MODE !== "disabled" || env.SITE_CMS_ALLOW_PUBLISH === "true")
      throw new Error("Der Pilotnachweis verwendet keine Verbindung der Produktion.");
  } else {
    if (env.STUDIOONE_PILOT === "true") throw new Error("STUDIOONE_PILOT gilt nur im Mandantenbetrieb.");
    for (const key of ["MARTIN_EMAIL", "NORA_EMAIL"])
      if (!emailPattern.test(env[key] || "") || synthetic(env[key] || ""))
        throw new Error(`${key}: persönliche reale E-Mail-Adresse erforderlich.`);
    if (
      env.MARTIN_EMAIL.trim().toLowerCase() ===
      env.NORA_EMAIL.trim().toLowerCase()
    )
      throw new Error("Martin und Nora benötigen unterschiedliche Konten.");
  }
  if (flag(env.ALLOW_SYNTHETIC_SEED))
    throw new Error("Demo-Seed ist in Produktion verboten.");
  readMailConfig(env);
}
export function readMailConfig(env = process.env) {
  const mode = env.MAIL_MODE || "disabled";
  if (!["disabled", "local", "test", "production"].includes(mode))
    throw new Error("MAIL_MODE ist ungültig.");
  const enabled = flag(env.ENABLE_EMAIL_SENDING);
  const confirmed = flag(env.SMTP_CONFIGURATION_CONFIRMED);
  const testRecipients = (env.TEST_MAIL_RECIPIENTS || "")
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  const dailyLimit = Number(env.DAILY_SEND_LIMIT || 20);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 500)
    throw new Error("DAILY_SEND_LIMIT muss zwischen 1 und 500 liegen.");
  const smtpAllowed =
    enabled && confirmed && ["test", "production"].includes(mode);
  if (enabled && !smtpAllowed)
    throw new Error(
      "Versand benötigt Mailmodus und bestätigte SMTP-Konfiguration.",
    );
  const port = Number(env.SMTP_PORT || 0);
  const secure = flag(env.SMTP_SECURE);
  if (smtpAllowed) {
    if (!["true", "false"].includes(env.SMTP_SECURE || ""))
      throw new Error("SMTP_SECURE muss ausdrücklich bestätigt sein.");
    if (
      env.SMTP_HOST !== "jovinus.metanet.ch" ||
      env.MAIL_FROM !== "njeker@studiojeker.ch" ||
      env.SMTP_USER !== "njeker@studiojeker.ch" ||
      !env.SMTP_PASSWORD ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    )
      throw new Error("Metanet SMTP-Konfiguration ist unvollständig.");
    if (
      mode === "test" &&
      (!testRecipients.length ||
        testRecipients.some(
          (v) =>
            !emailPattern.test(v) ||
            v.includes("*") ||
            !v.endsWith("@studiojeker.ch"),
        ))
    )
      throw new Error(
        "Testmodus benötigt festgelegte interne @studiojeker.ch-Empfänger.",
      );
  }
  return { mode, smtpAllowed, port, secure, testRecipients, dailyLimit };
}
export function sessionCookieName(env = process.env) {
  return env.NODE_ENV === "production"
    ? "__Host-akquise-session"
    : "akquise-session";
}
