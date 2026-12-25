/**
 * Generalprobe des Pilotnachweises über die echte HTTP-Schnittstelle:
 * Registrierung → Bestätigung → Einladung → Anmeldung → Passwort-Link →
 * Zwei-Faktor → KI-Entwurf → Freigabe → Versand → Status und Guthaben.
 * Die Anwendung läuft in derselben Betriebsart wie der echte Nachweis. Ersetzt
 * sind nur KI-Anbieter und Mailserver, siehe providers.mjs.
 * Braucht DATABASE_URL einer leeren, vorbereiteten Datenbank (Trennung aktiv).
 */
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import tls from "node:tls";

const appPort = Number(process.env.PILOT_APP_PORT || 3190);
const base = `http://localhost:${appPort}`;
process.env.TENANCY_BASE_URL = base;
process.env.TENANCY_ORIGIN = base;
const { Person } = await import("../client");
const { contactInput } = await import("../../../lib/import");
const { defaultLimits } = await import("../../../lib/product/limits");
type Person = InstanceType<typeof Person>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const tick = randomBytes(32).toString("hex");
const cap = 0.45;
const box = "test@pilot-probe.ch";
const mails: { to: string[]; from: string; data: string }[] = [];
const aiCalls: Json[] = [];
let dir: string, smtp: tls.Server, report: Server, app: ChildProcess;

/** Kleinster SMTP-Server mit TLS und Anmeldung. */
function mailServer(key: Buffer, cert: Buffer) {
  return tls.createServer({ key, cert }, (socket) => {
    let mail = { to: [] as string[], from: "", data: "" };
    let data = false, signedIn = false, buffer = "";
    const say = (line: string) => socket.write(`${line}\r\n`);
    say("220 probe");
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (let end; (end = buffer.indexOf("\r\n")) >= 0; ) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (data) {
          if (line === ".") {
            data = false;
            mails.push(mail);
            mail = { to: [], from: "", data: "" };
            say("250 ok");
          } else mail.data += `${line.replace(/^\./, "")}\n`;
        } else if (/^EHLO/i.test(line)) socket.write("250-probe\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN/i.test(line)) {
          signedIn = Buffer.from(line.split(" ")[2], "base64").toString() === "\0postfach\0nur-fuer-die-probe";
          say(signedIn ? "235 ok" : "535 nein");
        } else if (!signedIn && !/^QUIT/i.test(line)) say("530 anmelden");
        else if (/^MAIL FROM/i.test(line)) (mail.from = line), say("250 ok");
        else if (/^RCPT TO/i.test(line)) mail.to.push(/<(.+)>/.exec(line)![1]), say("250 ok");
        else if (/^DATA/i.test(line)) (data = true), say("354 los");
        else if (/^QUIT/i.test(line)) say("221 ende"), socket.end();
        else say("250 ok");
      }
    });
  });
}
const readable = (data: string) => {
  const text = /base64/i.test(data) ? data.replace(/(?:^[A-Za-z0-9+/=]{20,}\n)+/gm, (b) => Buffer.from(b.replace(/\n/g, ""), "base64").toString()) : data;
  return Buffer.from(text.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
};
async function mailTo(address: string, pattern: RegExp) {
  for (let i = 0; i < 60; i++) {
    const found = mails.findLast((m) => m.to.includes(address) && pattern.test(readable(m.data)));
    if (found) return readable(found.data);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Keine Mail an ${address} mit ${pattern}`);
}
const tokenIn = (text: string, path: string) => new RegExp(`/${path}\\?token=([\\w-]+)`).exec(text)![1];
function totp(secret: string, offset = 0) {
  const bits = [...secret].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const mac = createHmac("sha1", key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "pilot-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2",
    "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"), "-subj", "/CN=mail.pilot-probe.ch", "-addext", "subjectAltName=DNS:mail.pilot-probe.ch"], { stdio: "pipe" });
  smtp = mailServer(readFileSync(join(dir, "key.pem")), readFileSync(join(dir, "cert.pem"))).listen(0, "127.0.0.1");
  report = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      aiCalls.push(JSON.parse(body));
      res.end();
    });
  }).listen(0, "127.0.0.1");
  await Promise.all([smtp, report].map((s) => s.listening || new Promise((r) => s.once("listening", r))));
  const port = (s: tls.Server | Server) => String((s.address() as AddressInfo).port);
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(appPort)], {
    stdio: process.env.PILOT_LOG ? "inherit" : "ignore",
    detached: true,
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: process.env.DATABASE_URL,
      APP_URL: base,
      STUDIOONE_MULTI_TENANT: "true", STUDIOONE_PILOT: "true",
      ACCOUNT_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
      INTERNAL_MAIL_TICK_TOKEN: tick,
      MAIL_MODE: "disabled", ENABLE_EMAIL_SENDING: "false", SMTP_CONFIGURATION_CONFIRMED: "false",
      CUSTOMER_MAIL_SENDING: "true", PILOT_RECIPIENTS: box,
      ACCOUNT_SMTP_HOST: "mail.pilot-probe.ch", ACCOUNT_SMTP_PORT: "465", ACCOUNT_SMTP_USER: "postfach",
      ACCOUNT_SMTP_PASSWORD: "nur-fuer-die-probe", ACCOUNT_MAIL_FROM: box,
      // Das ältere Tagesbudget soll nicht vor dem Gesamtlimit greifen.
      CONTENT_DAILY_BUDGET_USD: "50",
      CONTENT_AI_ENABLED: "true", AI_TEXT_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "nur-fuer-die-probe", AI_MONTHLY_CAP_USD: String(cap),
      STUDIO_LOCAL_ASSETS: "true",
      PILOT_FAKE_PROVIDERS: "true", PILOT_FAKE_SMTP_PORT: port(smtp), PILOT_FAKE_REPORT_PORT: port(report),
      NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"),
      NODE_OPTIONS: `--import=${resolve("tests/tenancy/pilot/providers.mjs")}`,
    } as NodeJS.ProcessEnv,
  });
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${base}/api/health/live`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Anwendung startet nicht.");
});
after(() => {
  try {
    process.kill(-app.pid!);
  } catch {}
  smtp?.close();
  report?.close();
  rmSync(dir, { recursive: true, force: true });
});

const run = randomUUID().slice(0, 8);
const chef = `test+chef${run}@pilot-probe.ch`;
const team = `test+team${run}@pilot-probe.ch`;
const password = `Probe-${randomUUID()}`;
const owner = new Person();
const credits = async () => (await owner.get("account/credits")).json.credits;
const state = async () => (await owner.get("state")).json;

test("Vorbereitung: keine Testanmeldung, keine fremden Adressen", async () => {
  assert.equal((await new Person().get("account/demo")).status, 404);
  const stranger = await new Person().post("account/register", { company: "Fremd", name: "Fremde Person", email: "kunde@firma.ch", password, plan: "business" });
  assert.equal(stranger.status, 403, stranger.text);
});

test("Registrierung: KI, Versand und Einladung erst nach bestätigter Adresse", async () => {
  await owner.ok("account/register", { company: `Pilotfirma ${run}`, name: "Pia Pilot", email: chef, password, plan: "business" });
  assert.equal((await owner.post("account/team/invite", { email: team, role: "MEMBER" })).status, 402);
  assert.equal((await owner.post("customers", {})).status, 402);
  const mail = await mailTo(chef, /bestaetigen/);
  assert.match(mail, /From: StudioONE <test@pilot-probe\.ch>/);
  await new Person().ok("account/confirm", { token: tokenIn(mail, "bestaetigen") });
  assert.equal((await owner.get("account/me")).json.confirmed, true);
});

test("Einladung → Anmeldung → Passwort zurücksetzen → Zwei-Faktor", async () => {
  const foreign = await owner.post("account/team/invite", { email: "kunde@firma.ch", role: "MEMBER" });
  assert.equal(foreign.status, 403, foreign.text);
  assert.deepEqual(await owner.ok("account/team/invite", { email: team, role: "MEMBER" }), { sent: true });
  const token = tokenIn(await mailTo(team, /einladung/), "einladung");
  const member = new Person();
  await member.ok("account/invitation/accept", { token, name: "Tim Test", password });
  assert.equal((await new Person().post("account/invitation/accept", { token, name: "Nochmals", password })).status, 410);

  assert.deepEqual(await new Person().ok("account/password/forgot", { email: team }), { ok: true });
  const reset = tokenIn(await mailTo(team, /passwort\?token/), "passwort");
  const fresh = `Neu-${randomUUID()}`;
  await new Person().ok("account/password/reset", { token: reset, password: fresh });
  assert.equal((await member.get("state")).status, 401, "Alte Sitzung gilt weiter");
  assert.equal((await new Person().post("account/login", { email: team, password })).status, 401);
  const again = new Person();
  await again.ok("account/login", { email: team, password: fresh });

  const { secret } = await again.ok("account/mfa/start", { current: fresh });
  const { recoveryCodes } = await again.ok("account/mfa/enable", { code: totp(secret, -1) });
  assert.equal(recoveryCodes.length, 8);
  const { challenge } = await new Person().ok("account/login", { email: team, password: fresh });
  assert.ok(challenge, "Anmeldung verlangt keinen zweiten Schritt");
  const second = new Person();
  assert.equal((await second.post("account/login/code", { challenge, code: "000000" })).status, 401);
  await second.ok("account/login/code", { challenge, code: totp(secret) });
  assert.equal((await second.get("state")).status, 200);
});

test("KI-Entwurf → Freigabe → Versand ans Testpostfach → Status und Guthaben", async () => {
  const me = (await owner.get("account/me")).json;
  await owner.ok("account/company", {
    revision: me.company.revision, name: me.company.name,
    profile: { ...me.company.profile, website: "https://pilot-probe.ch", street: "Testweg 1", place: "0000 Testort" },
    knowledge: { ...me.company.knowledge, offers: "Testangebot", audiences: "Testkundschaft", voice: "Klar" },
  });
  await owner.ok("account/sender", { address: box, host: "mail.pilot-probe.ch", port: 465, user: "postfach", password: "nur-fuer-die-probe" });
  await owner.ok("account/sender/confirm", { code: /lautet (\d{6})/.exec(await mailTo(box, /lautet \d{6}/))![1] });

  const draft = async (email: string) => {
    await owner.ok("contacts", contactInput.parse({
      organisation: `Probe ${email}`, industry: "Test", region: "Test", salutation: "Frau", firstName: "Karin", lastName: `K${randomUUID().slice(0, 5)}`,
      position: "", email, website: "", sourceUrl: "https://example.com/quelle", verifiedAt: new Date().toISOString(), confidence: "VERIFIED",
      hook: "Eigenes Testpostfach.", service: "Beratung", legalCategory: "EXISTING_RELATIONSHIP", publicAuthority: false,
      newsletterConsent: false, newsletterEvidence: "", owner: "", notes: "",
    }));
    const c = (await state()).contacts.find((x: Json) => x.email === email);
    await owner.ok("legal", { contactId: c.id, revision: c.revision, allowed: true, rationale: "Eigenes Testpostfach, Pilotnachweis.", procurementReviewed: false });
    await owner.ok("drafts", { contactId: c.id });
    return c.id as string;
  };
  const current = async (contactId: string) => {
    const d = (await state()).drafts.find((x: Json) => x.contactId === contactId);
    const v = d.versions.find((x: Json) => x.version === d.version);
    return { id: d.id, version: d.version, hash: v.hash, contactRevision: v.contactRevision, subject: v.subject, body: v.body };
  };
  const recipient = `test+kundin${run}@pilot-probe.ch`;
  const contactId = await draft(recipient);
  const before = await credits();
  assert.equal(before.left, defaultLimits.trial.credits);

  // KI-Entwurf: genau ein Aufruf mit dem Profil genau dieser Firma.
  const first = await current(contactId);
  const calls = aiCalls.length;
  const answer = await owner.ok("mail-assistant/generate", { requestKey: randomUUID(), mode: "WRITE", briefing: "Freundlich und kurz schreiben.", items: [{ id: first.id, version: first.version }] });
  assert.equal(aiCalls.length, calls + 1);
  assert.match(JSON.stringify(aiCalls.at(-1)), new RegExp(`Pilotfirma ${run}`));
  assert.equal(before.left - (await credits()).left, defaultLimits.cost.TEXT);
  const suggestion = answer.result.mails[0];
  assert.match(suggestion.body, /hat die KI geschrieben/);
  assert.doesNotMatch((await current(contactId)).body, /KI geschrieben/, "Vorschlag wird ohne Übernahme gespeichert");
  await owner.ok(`drafts/${first.id}`, { version: first.version, recipient, subject: suggestion.subject, body: suggestion.body });

  // Freigabe und Versand über den eigenen Mailserver der Firma.
  const { subject, body, ...item } = await current(contactId);
  assert.equal(subject, "Vorschlag der KI");
  assert.match(body, /KI geschrieben/);
  const plan = { items: [item], read: true, confirmDispatch: true, mode: "immediate" };
  assert.equal((await owner.post("mail-review/approve-and-plan", { ...plan, read: false })).status >= 400, true);
  await owner.ok("mail-review/approve-and-plan", plan);
  const runTick = () => fetch(`${base}/api/internal/mail-tick`, { method: "POST", headers: { authorization: `Bearer ${tick}` } });
  await runTick();
  const received = await mailTo(recipient, /KI geschrieben/);
  assert.match(received, /List-Unsubscribe:\s+</);
  assert.match(received, /Testweg 1/);
  assert.doesNotMatch(received, /studiojeker\.ch/i);
  const delivery = (await state()).deliveries.find((d: Json) => d.recipient === recipient);
  assert.equal(delivery.status, "SENT");
  await owner.post("mail-review/approve-and-plan", plan);
  await runTick();
  assert.equal(mails.filter((m) => m.to.includes(recipient)).length, 1, "Doppelversand");
  assert.equal(before.left - (await credits()).left, defaultLimits.cost.TEXT, "Versand kostet kein Guthaben");

  // Fremde Adresse: durch den ganzen Ablauf bis zur letzten Sperre, nie beim Mailserver.
  const stranger = await draft("kunde@firma.ch");
  const { subject: s, body: b, ...other } = await current(stranger);
  assert.ok(s && b);
  await owner.post("mail-review/approve-and-plan", { ...plan, items: [other] });
  await runTick();
  assert.ok(!(await state()).deliveries.some((d: Json) => d.recipient === "kunde@firma.ch" && d.status === "SENT"));
});

test("Kostenlimit der Plattform hält, auch wenn Guthaben und Anbieter mehr zuliessen", async () => {
  const series = await owner.ok("studio/series", {
    title: "Probe", topic: "Probe", offer: "Test", goal: "Test", audience: "Test", tone: "Klar", channels: ["LINKEDIN"], count: 1, formats: ["1:1"],
    campaignId: null, customerId: null, referenceAssetIds: [], workspace: "CONTENT_DRAFT",
  });
  const ask = async (message: string) => {
    const job = await owner.ok("studio/jobs", { seriesId: series.id, kind: "CHAT", message, contentId: null, requestKey: randomUUID(), referenceIds: [], referenceRights: true, referenceTransfer: true, confirmedCosts: true });
    await owner.post(`studio/run/${job.id}`, { confirmedCosts: true });
    return (await owner.get(`studio/state?seriesId=${series.id}`)).json.jobs.find((j: Json) => j.id === job.id);
  };
  // Abgelehnte Anfrage: kein Guthaben, und die Reservierung wird zurückgegeben.
  const left = (await credits()).left;
  const refused = await ask("Anbieter lehnt ab");
  assert.equal(refused.status, "FAILED", JSON.stringify(refused));
  assert.equal((await credits()).left, left);
  const done = await ask("Ein kurzer Text bitte.");
  assert.equal(done.status, "SUCCEEDED", JSON.stringify(done));
  let blocked: Json = null;
  for (let i = 0; i < 34 && !blocked; i++) {
    const job = await ask(`Text ${i}`);
    if (job.status === "FAILED") blocked = job;
  }
  const calls = aiCalls.length;
  // Jede Antwort der Nachbildung kostet 5000 × 2 + 500 × 10 USD pro Million.
  assert.ok(calls * 0.015 <= cap, `${calls} Aufrufe überschreiten das Limit`);
  assert.ok(blocked, "Limit greift nicht");
  assert.match(blocked.error, /Kostenlimit der Plattform/);
  assert.deepEqual(mails.flatMap((m) => m.to).filter((to) => !/^test(\+\w+)?@pilot-probe\.ch$/.test(to)), [], "Mail an nicht freigegebene Adresse");
});
