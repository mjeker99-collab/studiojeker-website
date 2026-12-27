/**
 * End-to-end checks of /api/contact.php with a local captcha stand-in and a
 * local mail sink. Nothing leaves the machine.
 * Run: node scripts/test-contact-endpoint.mjs (needs PHP 8 with curl)
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const work = mkdtempSync(join(tmpdir(), "contact-test-"));
const mailbox = join(work, "mails.txt");
const stats = join(work, "statistik.json");
const sendmail = join(work, "sendmail.sh");
writeFileSync(sendmail, `#!/bin/sh\ncat >> "${mailbox}"\n`, { mode: 0o755 });
cpSync("public/api", join(work, "www/api"), { recursive: true });

// Captcha stand-in: only "good-token" is genuine, and only once per reset.
const used = new Set();
const captcha = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    const form = new URLSearchParams(body);
    assert.equal(form.has("remoteip"), false, "visitor IP must not be forwarded");
    const token = form.get("response");
    if (token === "outage") return response.writeHead(500).end("oops");
    if (form.get("secret") !== "test-secret") {
      return response.end(JSON.stringify({ success: false, "error-codes": ["invalid-input-secret"] }));
    }
    const genuine = token.startsWith("good-") && !used.has(token);
    used.add(token);
    response.end(JSON.stringify({
      success: genuine,
      hostname: token.includes("foreign") ? "evil.example.com" : "www.studiojeker.ch",
      "error-codes": genuine ? [] : ["invalid-input-response"],
    }));
  });
});
await new Promise((resolve) => captcha.listen(0, "127.0.0.1", resolve));

function writeConfig(overrides = {}) {
  const config = {
    turnstile_secret: "test-secret",
    turnstile_hostnames: ["www.studiojeker.ch"],
    turnstile_verify_url: `http://127.0.0.1:${captcha.address().port}/`,
    log_dir: work,
    rate_limit_max: 0,
    ...overrides,
  };
  writeFileSync(
    join(work, "www/api/turnstile.config.php"),
    `<?php return json_decode('${JSON.stringify(config)}', true);`,
  );
}

const port = 20000 + (process.pid % 20000);
const php = spawn("php", [
  "-d", `sendmail_path=${sendmail}`,
  "-d", "opcache.enable=0",
  "-S", `127.0.0.1:${port}`, "-t", join(work, "www"),
], { stdio: "ignore", env: { ...process.env, no_proxy: "127.0.0.1", NO_PROXY: "127.0.0.1", TMPDIR: work } });
const url = `http://127.0.0.1:${port}/api/contact.php`;

let tokenNumber = 0;
const genuine = {
  name: "Petra Muster",
  company: "Muster Rechtsschutzversicherung AG",
  email: "petra.muster@example.com",
  phone: "+41 32 000 00 00",
  message: "Guten Tag\n\nWir planen einen Imagefilm für unsere Geschäftsführung.",
  locale: "de",
  website: "",
};
/**
 * Made-up stand-in for the reported kind of spam: random letters as name and
 * message, invented address. TODO: align with the reported message once available.
 */
const spamPattern = {
  name: "hTqKxWzRbNpLdVs",
  company: "",
  email: "test.person@example.com",
  phone: "",
  message: "QmZrTxKvLpWbNcHdGs",
};

const mails = () => (existsSync(mailbox) ? readFileSync(mailbox, "utf8") : "");
const counted = (reason, locale) => {
  const days = existsSync(stats) ? JSON.parse(readFileSync(stats, "utf8")) : {};
  return Object.values(days).reduce((sum, day) => sum + (day[reason]?.[locale] ?? 0), 0);
};

async function post(fields, { form = false } = {}) {
  const response = await fetch(url, form
    ? { method: "POST", headers: { Accept: "text/html" }, body: new URLSearchParams(fields), redirect: "manual" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });
  return { status: response.status, text: await response.text() };
}

async function expectRejected(label, fields, status, reason, options) {
  const locale = fields.locale === "en" ? "en" : "de";
  const [mailsBefore, countBefore] = [mails(), counted(reason, locale)];
  const result = await post(fields, options);
  assert.equal(result.status, status, `${label}: status ${result.status} ${result.text}`);
  assert.equal(mails(), mailsBefore, `${label}: must not send an email`);
  assert.equal(counted(reason, locale), countBefore + 1, `${label}: must count ${reason}/${locale}`);
  console.log(`ok  ${label}`);
}

async function expectSent(label, fields, subject, options) {
  const before = mails().length;
  const result = await post(fields, options);
  assert.equal(result.status, options?.form ? 303 : 200, `${label}: ${result.status} ${result.text}`);
  const added = mails().slice(before);
  const encoded = added.match(/^Subject: (.+(?:\r?\n .+)*)/m)?.[1] ?? "";
  const decoded = Buffer.from(encoded.replace(/=\?UTF-8\?B\?|\?=|\s/g, ""), "base64").toString();
  assert.ok(decoded.startsWith(subject), `${label}: subject was "${decoded}"`);
  console.log(`ok  ${label}`);
}

const token = () => `good-${++tokenNumber}`;

try {
  writeConfig();
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await fetch(url).then(() => true, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  for (const locale of ["de", "en"]) {
    const base = { ...genuine, locale };
    await expectRejected(`${locale}: direct POST without token (JSON)`, base, 403, "captcha_missing");
    await expectRejected(`${locale}: direct POST without token (form)`, base, 403, "captcha_missing", { form: true });
    await expectRejected(`${locale}: empty token`, { ...base, turnstileToken: "  " }, 403, "captcha_missing");
    await expectRejected(`${locale}: token is not a string`, { ...base, turnstileToken: ["good-x"] }, 403, "captcha_missing");
    await expectRejected(`${locale}: forged token`, { ...base, turnstileToken: "forged" }, 403, "captcha_invalid");
    await expectRejected(`${locale}: oversized token`, { ...base, turnstileToken: "g".repeat(2049) }, 403, "captcha_invalid");
    await expectRejected(`${locale}: token from another website`, { ...base, turnstileToken: `good-foreign-${locale}` }, 403, "captcha_invalid");
    await expectRejected(`${locale}: captcha service down`, { ...base, turnstileToken: "outage" }, 503, "captcha_unavailable");
    await expectRejected(`${locale}: spam pattern without token`, { ...spamPattern, locale }, 403, "captcha_missing");
    await expectRejected(`${locale}: spam pattern with genuine token`, { ...spamPattern, locale, turnstileToken: token() }, 400, "random_text");
    await expectRejected(`${locale}: honeypot`, { ...base, website: "x", turnstileToken: token() }, 400, "honeypot");
    const kind = locale === "en" ? "Website enquiry" : "Website-Anfrage";
    await expectSent(`${locale}: genuine enquiry (JSON)`, { ...base, turnstileToken: token() }, `[Website] ${kind} — Petra Muster`);
    await expectSent(`${locale}: genuine enquiry (form)`, { ...base, "cf-turnstile-response": token() }, `[Website] ${kind}`, { form: true });
    await expectSent(`${locale}: odd name, normal message`, { ...base, name: spamPattern.name, turnstileToken: token() }, `[Spamverdacht] [Website] ${kind}`);
  }

  const reused = token();
  await expectSent("token used once", { ...genuine, turnstileToken: reused }, "[Website]");
  await expectRejected("token used twice", { ...genuine, turnstileToken: reused }, 403, "captcha_invalid");

  const limits = { name: [2, 120], company: [2, 160], phone: [6, 40], message: [10, 4000] };
  for (const [field, [minimum, maximum]] of Object.entries(limits)) {
    for (const length of [minimum - 1, maximum + 1]) {
      await expectRejected(`${field} with ${length} characters`,
        { ...genuine, [field]: "a".repeat(length), turnstileToken: token() }, 400, "invalid_fields");
    }
  }
  await expectRejected("email too short", { ...genuine, email: "a@b.c", turnstileToken: token() }, 400, "invalid_fields");
  await expectRejected("only a package, no message", { ...genuine, message: "Paket: AI Content Plus\n\nHallo", turnstileToken: token() }, 400, "invalid_fields");
  await expectRejected("package plus random text", { ...genuine, message: `Paket: AI Content Plus\n\n${spamPattern.message}`, turnstileToken: token() }, 400, "random_text");
  await expectSent("package plus genuine text", { ...genuine, message: `Paket: AI Content Plus\n\n${genuine.message}`, turnstileToken: token() }, "[Website]");
  await expectSent("optional fields empty", { ...genuine, company: "", phone: "", turnstileToken: token() }, "[Website]");

  writeConfig({ turnstile_secret: "" });
  await expectRejected("secret not configured", { ...genuine, turnstileToken: token() }, 503, "captcha_unavailable");
  writeConfig({ turnstile_secret: "wrong" });
  await expectRejected("secret wrong", { ...genuine, turnstileToken: token() }, 503, "captcha_unavailable");
  writeConfig({ rate_limit_max: 1, rate_limit_window_seconds: 600 });
  await post(genuine);
  await expectRejected("rate limit", { ...genuine, turnstileToken: token() }, 429, "rate_limited");

  const log = readFileSync(stats, "utf8");
  for (const value of [genuine.name, genuine.email, spamPattern.name, spamPattern.message, "127.0.0.1"]) {
    assert.equal(log.includes(value), false, `counters must not contain ${value}`);
  }
  console.log("ok  counters contain no personal data");

  // Genuine words that must never look random, and typical random strings that must.
  const check = `
    function field_length(string $v): int { return mb_strlen($v, 'UTF-8'); }
    require 'public/api/proxy-errors.php'; require 'public/api/contact-guard.php';
    echo json_encode(array_map('is_random_word', json_decode($argv[1], true)));`;
  const harmless = [
    "Rechtsschutzversicherung", "Geschäftsführung", "Herbstschmuck", "Schmidtschrift", "Angstschweiss",
    "Donaudampfschifffahrtsgesellschaft", "StudioJekerGmbH", "SwissCyberCare", "PricewaterhouseCoopers",
    "McDonaldsSchweizAG", "Brzęczyszczykiewicz", "Krstičević", "Wojciechowski", "Papadopoulos", "Schwarzschild",
    "GESCHÄFTSFÜHRERIN", "Veröffentlichung", "Srinivasan", "Nguyễn", "strengths", "Marktforschung",
    "www.studiojeker.ch", "https://example.com/aBcDeFgHiJkL", "petra.muster@example.com", "+41320000000",
  ];
  const random = [
    spamPattern.name, spamPattern.message, "XkGRtRkGBQxjYTsBwdZ", "bNmKlPqWsXzRtYv", "qwrtpsdfghjklz", "xkcdvbnmhjklrt",
  ];
  const judged = JSON.parse(execFileSync("php", ["-r", check, "--", JSON.stringify([...harmless, ...random])], { encoding: "utf8" }));
  const wrong = [...harmless, ...random].filter((_, index) => judged[index] !== index >= harmless.length);
  assert.deepEqual(wrong, [], "misjudged words");
  console.log(`ok  ${harmless.length} genuine and ${random.length} random words judged correctly`);
  console.log("\nAll contact endpoint checks passed.");
} finally {
  php.kill();
  captcha.close();
  rmSync(work, { recursive: true, force: true });
}
