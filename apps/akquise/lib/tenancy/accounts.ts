import { randomBytes } from "node:crypto";
import { Prisma, type UserRole } from "@prisma/client";
import { z } from "zod";
import { checkPassword, createSession, hashPassword } from "../auth";
import { appOrigin, isolatedTestEnvironment, pilotProof, pilotRecipient } from "../config.mjs";
import { customerKnowledgeSchema } from "../customer-knowledge";
import { db } from "../db";
import { PolicyError } from "../policy-error";
import { features, getPlan, planFeatures, plans, type FeatureKey } from "../product/config";
import { limitsSchema } from "../product/limits";
import { currentTenant, OPERATOR_ORG, orgId, runAsSystem, runAsTenant } from "./context";
import {
  newTotpSecret,
  openSecret,
  sealSecret,
  sha256,
  verifyTotp,
} from "./crypto";
import { companyProfileSchema } from "./profile";
import { sendAccountMail } from "./account-mail";
import { testNotice } from "./demo";
import { platformSpend } from "./spend";
import { demoOperator } from "./demo-data";
import { loadLimits } from "./limits-store";
import { isAdmin } from "./roles";
import { senderState } from "./sender";
import { loadTenant } from "./session";
import { allowance, creditSummary, creditUsage, metered, nextMonth, planRequestInput, subscriptionProblem, type PlanRequest } from "./subscription";

type Tx = Prisma.TransactionClient;
const password = z
  .string()
  .min(14, "Das Passwort braucht mindestens 14 Zeichen.")
  .max(256);
const email = z.string().trim().toLowerCase().email().max(254);
const personName = z.string().trim().min(2).max(100);
const token = z.string().min(20).max(100);
const planId = z.enum(plans.map((p) => p.id) as [string, ...string[]]);
const minutes = (n: number) => new Date(Date.now() + n * 60000);

const log = (tx: Tx, userId: string, organizationId: string, action: string, detail = {}) =>
  // createMany: writing without reading back works before a company is set.
  tx.audit.createMany({ data: { userId, organizationId, action, entityId: userId, detail } });
const lockCompany = (tx: Tx, id: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"accounts:" + id}))`;

/** Begrenzt Versuche pro Schlüssel; zählt in der Datenbank, gilt also auch nach Neustart. */
export async function throttle(key: string, limit: number, windowMinutes: number) {
  const id = sha256(`throttle:${key}`);
  const blocked = await runAsSystem(() =>
    db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const row = await tx.loginAttempt.findUnique({ where: { key: id } });
      const open = row?.lockedUntil && row.lockedUntil > new Date();
      if (open && row.failures >= limit) return true;
      await tx.loginAttempt.upsert({
        where: { key: id },
        create: { key: id, failures: 1, lockedUntil: minutes(windowMinutes) },
        update: open
          ? { failures: { increment: 1 } }
          : { failures: 1, lockedUntil: minutes(windowMinutes) },
      });
      return false;
    }),
  );
  if (blocked)
    throw new PolicyError("Zu viele Versuche. Bitte später erneut versuchen.", 429);
}

async function issueToken(
  tx: Tx,
  data: Omit<Prisma.AccountTokenUncheckedCreateInput, "id" | "expiresAt">,
  validMinutes: number,
) {
  const secret = randomBytes(32).toString("base64url");
  await tx.accountToken.create({
    data: { ...data, id: sha256(secret), expiresAt: minutes(validMinutes) },
  });
  return secret;
}
/** Einmalige Einlösung: Von zwei gleichzeitigen Versuchen gewinnt genau einer. */
async function redeem(tx: Tx, secret: string, kind: string) {
  const id = sha256(secret);
  const claimed = await tx.accountToken.updateMany({
    where: { id, kind, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1)
    throw new PolicyError("Dieser Link ist abgelaufen oder wurde schon verwendet.", 410);
  return tx.accountToken.findUniqueOrThrow({ where: { id } });
}
/** Legt die Mail ab. Verschickt wird sie danach mit sendAccountMail, sofern eingeschaltet. */
const queueMail = (tx: Tx, organizationId: string, recipient: string, subject: string, body: string) =>
  tx.accountMail.create({ data: { organizationId, recipient, subject, body } });
/** Im Pilotnachweis erhalten nur eigene Testpostfächer ein Konto. */
function assertPilotAccount(address: string) {
  if (pilotProof() && !pilotRecipient(address))
    throw new PolicyError("Im Pilotnachweis sind nur die freigegebenen Testadressen möglich.", 403);
}
const fictional = (address: string) => /\.example$/i.test(address);

async function assertSeat(tx: Tx, organizationId: string, countInvites: boolean) {
  const org = await tx.studioOrganization.findUniqueOrThrow({ where: { id: organizationId } });
  const limit = getPlan(org.plan).users;
  const used =
    (await tx.user.count({ where: { organizationId, active: true } })) +
    (countInvites
      ? await tx.accountToken.count({
          where: { organizationId, kind: "INVITE", usedAt: null, expiresAt: { gt: new Date() } },
        })
      : 0);
  if (used >= limit)
    throw new PolicyError(
      `Dein Abo ${getPlan(org.plan).name} umfasst ${limit} Benutzer. Deaktiviere ein Konto oder wechsle das Abo.`,
      409,
    );
}

// ---- Registrierung, Anmeldung, Passwort ----

export async function register(raw: unknown, userAgent: string) {
  const input = z
    .object({
      company: z.string().trim().min(2).max(120),
      name: personName,
      email,
      password,
      plan: planId,
    })
    .strict()
    .parse(raw);
  assertPilotAccount(input.email);
  const passwordHash = hashPassword(input.password);
  const { session, confirmation } = await runAsSystem(() =>
    db.$transaction(async (tx) => {
      if (isolatedTestEnvironment() && (await tx.studioOrganization.count()) >= 60)
        throw new PolicyError("Alle Testplätze sind vergeben.", 403);
      if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } }))
        throw new PolicyError(
          "Mit dieser Adresse ist keine Registrierung möglich. Melde dich an oder setze das Passwort zurück.",
          409,
        );
      const organizationId = `f_${randomBytes(12).toString("hex")}`;
      const { trial } = await loadLimits();
      await tx.studioOrganization.create({
        data: {
          id: organizationId,
          name: input.company,
          plan: input.plan,
          // Kein kostenpflichtiges Abo: Testzeitraum mit kleinem Guthaben bis zur Freischaltung.
          subscription: "TRIAL",
          trialEndsAt: minutes(trial.days * 24 * 60),
          confirmedAt: null,
          brand: {},
          profile: { ...companyProfileSchema.parse({}), senderName: input.name, senderEmail: input.email },
        },
      });
      const user = await tx.user.create({
        data: { organizationId, name: input.name, email: input.email, passwordHash, role: "ORG_ADMIN" },
      });
      await log(tx, user.id, organizationId, "COMPANY_REGISTERED", { plan: input.plan });
      return { session: await createSession(tx, user, userAgent), confirmation: await issueConfirmation(tx, user) };
    }),
  );
  await sendAccountMail(confirmation.mail, confirmation.link);
  return session;
}
/** Ohne bestätigte Adresse gibt es weder KI noch Versand noch Einladungen. */
async function issueConfirmation(tx: Tx, user: { id: string; name: string; email: string; organizationId: string }) {
  await tx.accountToken.deleteMany({ where: { userId: user.id, kind: "CONFIRM" } });
  const secret = await issueToken(tx, { organizationId: user.organizationId, kind: "CONFIRM", userId: user.id }, 24 * 60);
  return {
    link: `${appOrigin()}/bestaetigen?token=${secret}`,
    mail: await queueMail(tx, user.organizationId, user.email, "StudioONE: E-Mail-Adresse bestätigen", `Guten Tag ${user.name}\n\nMit dem Link in dieser Mail bestätigst du deine Adresse. Er gilt 24 Stunden.`),
  };
}
export async function resendConfirmation(actor: Actor) {
  assertAdmin(actor);
  if (currentTenant()!.confirmed) throw new PolicyError("Deine Adresse ist bereits bestätigt.", 409);
  await throttle(`confirm:${orgId()}`, 5, 60);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  const { mail, link } = await db.$transaction((tx) => issueConfirmation(tx, user));
  const sent = await sendAccountMail(mail, link);
  if (!sent && !isolatedTestEnvironment())
    throw new PolicyError("Die Mail konnte nicht verschickt werden. Bitte versuche es später nochmals.", 502);
  // The test environment sends nothing, so it shows the link instead.
  return { ok: true, ...(sent ? {} : { testLink: link }) };
}
export async function confirmEmail(raw: unknown) {
  const input = z.object({ token }).strict().parse(raw);
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      const claim = await redeem(tx, input.token, "CONFIRM");
      await tx.studioOrganization.update({ where: { id: claim.organizationId }, data: { confirmedAt: new Date() } });
      await log(tx, claim.userId!, claim.organizationId, "EMAIL_CONFIRMED");
      return { ok: true };
    }),
  );
}

/** Zweiter Schritt der Anmeldung. */
export async function completeMfa(raw: unknown, userAgent: string) {
  const input = z
    .object({ challenge: token, code: z.string().trim().min(6).max(20) })
    .strict()
    .parse(raw);
  const id = sha256(input.challenge);
  await throttle(`mfa:${id}`, 5, 10);
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      const challenge = await tx.accountToken.findFirst({
        where: { id, kind: "MFA", usedAt: null, expiresAt: { gt: new Date() } },
      });
      if (!challenge?.userId)
        throw new PolicyError("Anmeldung abgelaufen. Bitte neu anmelden.", 401);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"mfa:" + challenge.userId}))`;
      const user = await tx.user.findUniqueOrThrow({ where: { id: challenge.userId } });
      if (!user.active) throw new PolicyError("Anmeldung nicht möglich.", 401);
      await confirmSecondFactor(tx, user, input.code);
      await redeem(tx, input.challenge, "MFA");
      return createSession(tx, user, userAgent);
    }),
  );
}
type MfaUser = { id: string; totpSecret: string | null; totpLastStep: number | null; recoveryCodes: string[] };
async function confirmSecondFactor(tx: Tx, user: MfaUser, code: string) {
  const step =
    user.totpSecret &&
    verifyTotp(openSecret(user.totpSecret, `totp:${user.id}`), code, user.totpLastStep);
  if (step) {
    await tx.user.update({ where: { id: user.id }, data: { totpLastStep: step } });
    return;
  }
  const hash = sha256(code.toLowerCase());
  if (!user.recoveryCodes.includes(hash)) throw new PolicyError("Der Code stimmt nicht.", 401);
  await tx.user.update({
    where: { id: user.id },
    data: { recoveryCodes: user.recoveryCodes.filter((c) => c !== hash) },
  });
}

/** Antwortet immer gleich, damit niemand bestehende Konten abfragen kann. */
export async function forgotPassword(raw: unknown) {
  const input = z.object({ email }).strict().parse(raw);
  await throttle(`reset:${input.email}`, 3, 60);
  const reset = await runAsSystem(() =>
    db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { email: input.email } });
      if (!user?.active) return null;
      await tx.accountToken.deleteMany({ where: { userId: user.id, kind: "RESET" } });
      const secret = await issueToken(
        tx,
        { organizationId: user.organizationId, kind: "RESET", userId: user.id },
        30,
      );
      // The link itself is not stored in readable form.
      const mail = await queueMail(
        tx,
        user.organizationId,
        user.email,
        "StudioONE: Passwort zurücksetzen",
        `Guten Tag ${user.name}\n\nMit dem Link in dieser Mail setzt du dein Passwort zurück. Er gilt 30 Minuten.`,
      );
      return { mail, link: `${appOrigin()}/passwort?token=${secret}` };
    }),
  );
  // Not awaited: the response time must not reveal whether the account exists.
  if (reset) void sendAccountMail(reset.mail, reset.link);
  return {
    ok: true,
    // Nur für erfundene Testpersonen (.example), weil hier keine Mail hinausgeht.
    ...(reset && isolatedTestEnvironment() && fictional(input.email)
      ? { testLink: reset.link }
      : {}),
  };
}
export async function resetPassword(raw: unknown) {
  const input = z.object({ token, password }).strict().parse(raw);
  const passwordHash = hashPassword(input.password);
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      const claim = await redeem(tx, input.token, "RESET");
      const user = await tx.user.findUniqueOrThrow({ where: { id: claim.userId! } });
      if (!user.active) throw new PolicyError("Konto ist nicht aktiv.", 403);
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.accountToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      await tx.loginAttempt.deleteMany({ where: { key: sha256(user.email) } });
      await log(tx, user.id, user.organizationId, "PASSWORD_RESET");
      return { ok: true };
    }),
  );
}
export async function invitation(secret: string) {
  return runAsSystem(async () => {
    const invite = await db.accountToken.findFirst({
      where: { id: sha256(secret), kind: "INVITE", usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!invite) throw new PolicyError("Diese Einladung ist abgelaufen oder wurde schon verwendet.", 410);
    const org = await db.studioOrganization.findUniqueOrThrow({ where: { id: invite.organizationId } });
    return { company: org.name, email: invite.email, role: invite.role };
  });
}
export async function acceptInvitation(raw: unknown, userAgent: string) {
  const input = z.object({ token, name: personName, password }).strict().parse(raw);
  const passwordHash = hashPassword(input.password);
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      const invite = await redeem(tx, input.token, "INVITE");
      await lockCompany(tx, invite.organizationId);
      await assertSeat(tx, invite.organizationId, false);
      if (await tx.user.findUnique({ where: { email: invite.email }, select: { id: true } }))
        throw new PolicyError("Zu dieser Adresse gibt es bereits ein Konto.", 409);
      const user = await tx.user.create({
        data: {
          organizationId: invite.organizationId,
          name: input.name,
          email: invite.email,
          passwordHash,
          role: invite.role,
        },
      });
      await log(tx, user.id, invite.organizationId, "INVITATION_ACCEPTED");
      return createSession(tx, user, userAgent);
    }),
  );
}

// ---- Angemeldet: eigenes Konto ----

type Actor = { id: string; role: UserRole };
export async function accountState(actor: Actor, currentSession: string) {
  const organizationId = orgId();
  const admin = isAdmin(actor.role);
  const [org, me, users, invites, sessions, integrations] = await Promise.all([
    db.studioOrganization.findUniqueOrThrow({ where: { id: organizationId } }),
    db.user.findUniqueOrThrow({ where: { id: actor.id } }),
    db.user.findMany({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, role: true, active: true, totpEnabledAt: true, lastLoginAt: true },
    }),
    db.accountToken.findMany({
      where: { kind: "INVITE", usedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true },
    }),
    db.session.findMany({
      where: { userId: actor.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, userAgent: true },
    }),
    db.organizationIntegration.findMany({ select: { provider: true, label: true, updatedAt: true } }),
  ]);
  const plan = getPlan(org.plan);
  const included = new Set(planFeatures(plan));
  return {
    subscription: metered()
      ? {
          state: org.subscription,
          trialEndsAt: org.trialEndsAt,
          endsAt: org.endsAt,
          problem: subscriptionProblem(currentTenant()!),
          request: org.planRequest as PlanRequest | null,
          features: (Object.keys(features) as FeatureKey[])
            .filter((key) => plans.some((p) => planFeatures(p).includes(key)))
            .map((key) => ({ key, label: features[key].label, included: included.has(key), state: features[key].customer })),
        }
      : null,
    credits: await creditSummary(),
    mail: await senderState(),
    setup: await setupState(),
    confirmed: currentTenant()!.confirmed,
    company: {
      id: org.id,
      name: org.name,
      revision: org.profileRevision,
      profile: currentTenant()!.profile,
      knowledge: currentTenant()!.knowledge,
    },
    plan: { id: plan.id, name: plan.name, users: plan.users },
    me: {
      id: me.id,
      name: me.name,
      email: me.email,
      role: me.role,
      mfa: Boolean(me.totpEnabledAt),
      recoveryCodes: me.recoveryCodes.length,
    },
    admin,
    platform: actor.role === "PLATFORM_ADMIN",
    seats: { used: users.filter((u) => u.active).length, invited: invites.length },
    // Members see who works with them, not addresses, login times or invitations.
    users: admin
      ? users.map(({ totpEnabledAt, ...u }) => ({ ...u, mfa: Boolean(totpEnabledAt) }))
      : users.filter((u) => u.active).map(({ id, name, role }) => ({ id, name, role, active: true })),
    invites: admin ? invites : [],
    sessions: sessions.map((s) => ({
      key: s.id.slice(0, 12),
      createdAt: s.createdAt,
      userAgent: s.userAgent,
      current: s.id === currentSession,
    })),
    integrations: admin ? integrations : [],
    sandbox: isolatedTestEnvironment(),
    test: testNotice(),
  };
}
/** Einrichtung: Jeder Schritt ergibt sich aus den Daten der Firma, nichts wird von Hand abgehakt. */
async function setupState() {
  if (!metered()) return null;
  const { profile, knowledge, mail, plan } = currentTenant()!;
  const [people, brand, jobs] = await Promise.all([
    db.user.count({ where: { active: true } }),
    db.libraryItem.count({ where: { kind: "IMAGE", archivedAt: null } }),
    db.studioJob.count({ where: { status: { in: ["SUCCEEDED", "APPLIED"] } } }),
  ]);
  return [
    { area: "Firmenprofil", label: "Firma und Website erfassen", done: Boolean(profile.website && profile.street && profile.place) },
    { area: "Firmenprofil", label: "Angebot, Zielgruppe und Ton beschreiben", done: Boolean(knowledge.offers && knowledge.audiences && knowledge.voice) },
    { area: "Bibliothek", label: "Logo oder Bilder ablegen", done: brand > 0 },
    ...(getPlan(plan).users > 1 ? [{ area: "Team", label: "Team einladen", done: people > 1 }] : []),
    ...(planFeatures(getPlan(plan)).includes("acquisition") ? [{ area: "Mailversand", label: "Absender bestätigen", done: mail?.status === "VERIFIED" }] : []),
    { area: "Arbeitsbereich", label: "Erste Aufgabe starten", done: jobs > 0 },
  ];
}
/** Wunsch der Firma. Ohne Zahlungsanbindung bestätigt ihn die Plattform-Administration. */
export async function requestPlan(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  if (!metered()) throw new PolicyError("Für diese Firma gibt es kein Abo.", 409);
  const input = planRequestInput.parse(raw);
  if (input.type === "PLAN") {
    const limit = getPlan(input.plan).users;
    const active = await db.user.count({ where: { active: true } });
    if (active > limit)
      throw new PolicyError(`${getPlan(input.plan).name} umfasst ${limit} Benutzer, bei dir sind ${active} aktiv. Deaktiviere zuerst Konten.`, 409);
  }
  const request: PlanRequest | null = input.type === "WITHDRAW" ? null : { ...input, at: new Date().toISOString() };
  await db.studioOrganization.update({ where: { id: orgId() }, data: { planRequest: request ?? Prisma.DbNull } });
  await log(db, actor.id, orgId(), "PLAN_REQUESTED", input);
  return { ok: true };
}
async function assertPassword(actor: Actor, value: string) {
  await throttle(`password:${actor.id}`, 8, 15);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!checkPassword(value, user.passwordHash))
    throw new PolicyError("Das aktuelle Passwort stimmt nicht.", 403);
  return user;
}
export async function changePassword(actor: Actor, currentSession: string, raw: unknown) {
  const input = z.object({ current: z.string().min(1).max(256), password }).strict().parse(raw);
  await assertPassword(actor, input.current);
  const passwordHash = hashPassword(input.password);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.id }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: actor.id, id: { not: currentSession } } });
    await log(tx, actor.id, orgId(), "PASSWORD_CHANGED");
  });
  return { ok: true };
}
export async function endOtherSessions(actor: Actor, currentSession: string) {
  const { count } = await db.session.deleteMany({
    where: { userId: actor.id, id: { not: currentSession } },
  });
  return { ended: count };
}
export async function startMfa(actor: Actor, raw: unknown) {
  const input = z.object({ current: z.string().min(1).max(256) }).strict().parse(raw);
  const user = await assertPassword(actor, input.current);
  if (user.totpEnabledAt) throw new PolicyError("Zwei-Faktor ist bereits aktiv.", 409);
  const secret = newTotpSecret();
  await db.user.update({
    where: { id: actor.id },
    data: { totpSecret: sealSecret(secret, `totp:${actor.id}`), totpLastStep: null },
  });
  return {
    secret,
    uri: `otpauth://totp/StudioONE:${encodeURIComponent(user.email)}?secret=${secret}&issuer=StudioONE`,
  };
}
export async function enableMfa(actor: Actor, currentSession: string, raw: unknown) {
  const input = z.object({ code: z.string().trim().length(6) }).strict().parse(raw);
  await throttle(`mfa-setup:${actor.id}`, 10, 15);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!user.totpSecret || user.totpEnabledAt)
    throw new PolicyError("Bitte die Einrichtung neu starten.", 409);
  const step = verifyTotp(openSecret(user.totpSecret, `totp:${user.id}`), input.code, null);
  if (!step) throw new PolicyError("Der Code stimmt nicht. Prüfe die Uhrzeit deines Telefons.", 400);
  const codes = Array.from({ length: 8 }, () => randomBytes(5).toString("hex"));
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: { totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: codes.map(sha256) },
    });
    await tx.session.deleteMany({ where: { userId: actor.id, id: { not: currentSession } } });
    await log(tx, actor.id, orgId(), "MFA_ENABLED");
  });
  return { recoveryCodes: codes };
}
export async function disableMfa(actor: Actor, raw: unknown) {
  const input = z.object({ current: z.string().min(1).max(256) }).strict().parse(raw);
  await assertPassword(actor, input.current);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [] },
    });
    await log(tx, actor.id, orgId(), "MFA_DISABLED");
  });
  return { ok: true };
}

// ---- Firmen-Administration ----

function assertAdmin(actor: Actor) {
  if (!isAdmin(actor.role))
    throw new PolicyError("Das darf nur die Firmen-Administration.", 403);
}
const assignable = z.enum(["ORG_ADMIN", "MEMBER"]);
export async function inviteUser(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z.object({ email, role: assignable }).strict().parse(raw);
  assertPilotAccount(input.email);
  if (!currentTenant()!.confirmed) throw new PolicyError("Bitte bestätige zuerst deine E-Mail-Adresse.", 402);
  const organizationId = orgId();
  const taken = await runAsSystem(() =>
    db.user.findUnique({ where: { email: input.email }, select: { id: true } }),
  );
  if (taken) throw new PolicyError("Diese Adresse kann nicht eingeladen werden.", 409);
  const { mail, link } = await db.$transaction(async (tx) => {
    await lockCompany(tx, organizationId);
    await tx.accountToken.deleteMany({ where: { kind: "INVITE", email: input.email, usedAt: null } });
    await assertSeat(tx, organizationId, true);
    const secret = await issueToken(
      tx,
      { organizationId, kind: "INVITE", email: input.email, role: input.role, createdBy: actor.id },
      7 * 24 * 60,
    );
    const mail = await queueMail(tx, organizationId, input.email, "Einladung zu StudioONE", `Du wurdest zu ${currentTenant()!.name} eingeladen. Der Link in dieser Mail gilt 7 Tage.`);
    await log(tx, actor.id, organizationId, "USER_INVITED", { role: input.role });
    return { mail, link: `${appOrigin()}/einladung?token=${secret}` };
  });
  // Without mail delivery the inviting admin sees the link once and passes it on personally.
  return (await sendAccountMail(mail, link)) ? { sent: true } : { link };
}
export async function revokeInvitation(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z.object({ id: z.string().length(64) }).strict().parse(raw);
  const { count } = await db.accountToken.deleteMany({
    where: { id: input.id, kind: "INVITE", usedAt: null },
  });
  if (!count) throw new PolicyError("Einladung nicht gefunden.", 404);
  return { ok: true };
}
export async function updateUser(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z
    .object({ id: z.string().min(1).max(60), role: assignable.optional(), active: z.boolean().optional() })
    .strict()
    .parse(raw);
  const organizationId = orgId();
  return db.$transaction(async (tx) => {
    await lockCompany(tx, organizationId);
    const user = await tx.user.findFirst({ where: { id: input.id, organizationId } });
    if (!user) throw new PolicyError("Konto nicht gefunden.", 404);
    if (user.role === "PLATFORM_ADMIN")
      throw new PolicyError("Das Konto der Plattform-Administration wird hier nicht geändert.", 403);
    if (input.active && !user.active) await assertSeat(tx, organizationId, false);
    await tx.user.update({ where: { id: user.id }, data: { role: input.role, active: input.active } });
    if (!(await tx.user.count({ where: { organizationId, active: true, role: { in: ["ORG_ADMIN", "PLATFORM_ADMIN"] } } })))
      throw new PolicyError("Mindestens eine Person muss die Firma verwalten können.", 409);
    // Rechte wirken sofort: offene Sitzungen enden bei jeder Änderung.
    await tx.session.deleteMany({ where: { userId: user.id } });
    await log(tx, actor.id, organizationId, "USER_UPDATED", input);
    return { ok: true };
  });
}
export async function saveCompany(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z
    .object({
      revision: z.number().int().positive(),
      name: z.string().trim().min(2).max(120),
      profile: companyProfileSchema,
      knowledge: customerKnowledgeSchema,
    })
    .strict()
    .parse(raw);
  const { count } = await db.studioOrganization.updateMany({
    where: { id: orgId(), profileRevision: input.revision },
    data: {
      name: input.name,
      profile: input.profile,
      knowledge: input.knowledge,
      profileRevision: { increment: 1 },
    },
  });
  if (!count) throw new PolicyError("Das Profil wurde inzwischen geändert. Bitte neu laden.", 409);
  await log(db, actor.id, orgId(), "COMPANY_PROFILE_SAVED", { revision: input.revision + 1 });
  return { revision: input.revision + 1 };
}
export async function saveIntegration(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z
    .object({
      provider: z.literal("MAILCHIMP"),
      apiKey: z.string().trim().regex(/^[a-z0-9]{10,60}-[a-z]{2,4}\d{1,3}$/i, "Das ist kein gültiger Mailchimp-Schlüssel."),
    })
    .strict()
    .parse(raw);
  if (isolatedTestEnvironment())
    throw new PolicyError("Die Testumgebung nimmt keine echten Zugangsdaten an.", 403);
  const organizationId = orgId();
  const data = {
    encrypted: sealSecret(JSON.stringify({ apiKey: input.apiKey }), `integration:${organizationId}:${input.provider}`),
    label: `Endet auf …${input.apiKey.slice(-9)}`,
    updatedBy: actor.id,
  };
  await db.organizationIntegration.upsert({
    where: { organizationId_provider: { organizationId, provider: input.provider } },
    create: { organizationId, provider: input.provider, ...data },
    update: data,
  });
  await log(db, actor.id, organizationId, "INTEGRATION_SAVED", { provider: input.provider });
  return { ok: true };
}
export async function removeIntegration(actor: Actor, raw: unknown) {
  assertAdmin(actor);
  const input = z.object({ provider: z.literal("MAILCHIMP") }).strict().parse(raw);
  await db.organizationIntegration.deleteMany({ where: input });
  await log(db, actor.id, orgId(), "INTEGRATION_REMOVED", input);
  return { ok: true };
}

// ---- Plattform-Administration: Firmen und Zahlen, keine Kundeninhalte ----

function assertPlatform(actor: Actor) {
  if (actor.role !== "PLATFORM_ADMIN") throw new PolicyError("Nicht gefunden.", 404);
}
export async function platformState(actor: Actor) {
  assertPlatform(actor);
  return runAsSystem(async () => {
    const [orgs, counts] = await Promise.all([
      db.studioOrganization.findMany({
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, plan: true, status: true, createdAt: true, subscription: true, trialEndsAt: true, endsAt: true, planRequest: true },
      }),
      db.user.groupBy({ by: ["organizationId"], where: { active: true }, _count: true }),
    ]);
    const limits = await loadLimits();
    const customers = orgs.filter((org) => ![OPERATOR_ORG, demoOperator.id].includes(org.id));
    // Numbers only: the sums run inside each company, so no content leaves its context.
    const usage = new Map(
      await Promise.all(
        customers.map(async ({ id }) => {
          const tenant = (await loadTenant(id, true))!;
          const used = await runAsTenant(tenant, () => creditUsage());
          return [id, { used: used.used, total: allowance(tenant).credits + used.extra, costUsd: used.costUsd, costLimitUsd: allowance(tenant).costUsd }] as const;
        }),
      ),
    );
    return {
      limits,
      spend: await platformSpend(),
      simulated: process.env.AI_TEXT_PROVIDER === "simulated",
      // Berechnet aus freigeschalteten Abos. Es ist noch keine Zahlung angeschlossen.
      monthlyChf: customers
        .filter((org) => org.subscription === "ACTIVE" && org.status === "ACTIVE" && org.id !== demoOperator.id)
        .reduce((sum, org) => sum + getPlan(org.plan).monthlyChf, 0),
      companies: customers.map((org) => ({
        ...org,
        usage: usage.get(org.id)!,
        planName: getPlan(org.plan).name,
        limit: getPlan(org.plan).users,
        users: counts.find((c) => c.organizationId === org.id)?._count ?? 0,
      })),
    };
  });
}
export async function updateCompany(actor: Actor, raw: unknown) {
  assertPlatform(actor);
  const input = z
    .object({
      id: z.string().min(1).max(60),
      plan: planId.optional(),
      status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
      activate: z.literal(true).optional(),
      request: z.enum(["ACCEPT", "DECLINE"]).optional(),
      grant: z.object({ credits: z.number().int().min(1).max(100000), note: z.string().trim().max(200) }).strict().optional(),
    })
    .strict()
    .parse(raw);
  const own = orgId();
  if ([own, OPERATOR_ORG].includes(input.id) && input.status === "SUSPENDED")
    throw new PolicyError("Die eigene Firma kann nicht gesperrt werden.", 409);
  if (input.grant) {
    const grant = input.grant;
    const tenant = await runAsSystem(() => loadTenant(input.id, true));
    if (!tenant) throw new PolicyError("Firma nicht gefunden.", 404);
    // Zusatzguthaben gilt im laufenden Monat.
    await runAsTenant(tenant, () => db.creditGrant.create({ data: { organizationId: input.id, ...grant, createdBy: actor.id } }));
  }
  return runAsSystem(() =>
    db.$transaction(async (tx) => {
      await lockCompany(tx, input.id);
      const org = await tx.studioOrganization.findUnique({ where: { id: input.id } });
      if (!org) throw new PolicyError("Firma nicht gefunden.", 404);
      const request = input.request ? (org.planRequest as PlanRequest | null) : null;
      if (input.request && !request) throw new PolicyError("Es liegt kein Wunsch vor.", 409);
      const accepted = input.request === "ACCEPT" ? request : null;
      const plan = input.plan ?? (accepted?.type === "PLAN" ? accepted.plan : undefined);
      if (plan && plan !== org.plan) {
        const active = await tx.user.count({ where: { organizationId: org.id, active: true } });
        if (active > getPlan(plan).users)
          throw new PolicyError(`${getPlan(plan).name} umfasst ${getPlan(plan).users} Benutzer, aktiv sind ${active}.`, 409);
      }
      await tx.studioOrganization.update({
        where: { id: org.id },
        data: {
          plan,
          status: input.status,
          ...(input.request ? { planRequest: Prisma.DbNull } : {}),
          ...(input.activate || accepted?.type === "PLAN" ? { subscription: "ACTIVE", trialEndsAt: null, endsAt: null } : {}),
          // Gekündigt wird auf Monatsende; bis dahin bleibt alles nutzbar.
          ...(accepted?.type === "CANCEL" ? { subscription: "CANCELED", trialEndsAt: null, endsAt: nextMonth() } : {}),
        },
      });
      if (input.status === "SUSPENDED")
        await tx.session.deleteMany({ where: { organizationId: input.id } });
      await log(tx, actor.id, own, "PLATFORM_COMPANY_UPDATED", input);
      return { ok: true };
    }),
  );
}

export async function saveLimits(actor: Actor, raw: unknown) {
  assertPlatform(actor);
  const value = limitsSchema.parse(raw);
  const own = orgId();
  return runAsSystem(async () => {
    await db.platformSetting.upsert({
      where: { id: "limits" },
      create: { id: "limits", value, updatedBy: actor.id },
      update: { value, updatedBy: actor.id },
    });
    await log(db, actor.id, own, "PLATFORM_LIMITS_SAVED");
    return { ok: true };
  });
}
