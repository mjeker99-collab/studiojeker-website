import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { login, requireUser, tokenHash } from "@/lib/auth";
import { appOrigin, sessionCookieName } from "@/lib/config.mjs";
import { PolicyError } from "@/lib/policy";
import * as accounts from "@/lib/tenancy/accounts";
import { multiTenant } from "@/lib/tenancy/context";
import { demoLogin, demoPeople } from "@/lib/tenancy/demo";
import * as sender from "@/lib/tenancy/sender";
import { inSession } from "@/lib/tenancy/session";
import { creditSummary } from "@/lib/tenancy/subscription";
import { researchCompany } from "@/lib/tenancy/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };

async function setSession(session: { token: string; expiresAt: Date }) {
  (await cookies()).set(sessionCookieName(), session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: session.expiresAt,
  });
  return { ok: true };
}
/** Nur für die Drosselung. Der Netzrand von Render setzt cf-connecting-ip selbst. */
const client = (req: NextRequest) =>
  req.headers.get("cf-connecting-ip")?.slice(0, 60) ||
  req.headers.get("x-forwarded-for")?.split(",")[0].trim().slice(0, 60) || "local";

async function readJson(req: NextRequest) {
  const text = await req.text();
  if (text.length > 40000) throw new PolicyError("Anfrage zu gross.", 413);
  try {
    return JSON.parse(text || "{}") as unknown;
  } catch {
    throw new PolicyError("Ungültige Anfrage.");
  }
}

async function handle(req: NextRequest, route: string): Promise<unknown> {
  if (req.method === "GET") {
    if (route === "invitation")
      return accounts.invitation(req.nextUrl.searchParams.get("token") || "");
    if (route === "demo") return demoPeople();
  }
  const agent = req.headers.get("user-agent") || "";
  if (req.method === "POST") {
    if (route === "register") {
      await accounts.throttle(`register:${client(req)}`, 10, 60);
      return setSession(await accounts.register(await readJson(req), agent));
    }
    if (route === "login") {
      await accounts.throttle(`login:${client(req)}`, 60, 15);
      const body = (await readJson(req)) as { email?: unknown; password?: unknown };
      if (typeof body.email !== "string" || typeof body.password !== "string" || body.email.length > 254 || body.password.length > 256)
        throw new PolicyError("Bitte E-Mail und Passwort eingeben.");
      const result = await login(body.email, body.password, agent);
      if ("error" in result) throw new PolicyError(result.error, 401);
      if ("challenge" in result) return { challenge: result.challenge };
      return setSession(result);
    }
    if (route === "login/code")
      return setSession(await accounts.completeMfa(await readJson(req), agent));
    if (route === "password/forgot") {
      await accounts.throttle(`forgot:${client(req)}`, 20, 60);
      return accounts.forgotPassword(await readJson(req));
    }
    if (route === "confirm") return accounts.confirmEmail(await readJson(req));
    if (route === "password/reset") return accounts.resetPassword(await readJson(req));
    if (route === "invitation/accept")
      return setSession(await accounts.acceptInvitation(await readJson(req), agent));
    if (route === "demo") {
      await accounts.throttle(`demo:${client(req)}`, 120, 15);
      return setSession(await demoLogin(await readJson(req), agent));
    }
  }
  const user = await requireUser();
  const session = tokenHash((await cookies()).get(sessionCookieName())!.value);
  if (req.method === "GET") {
    if (route === "me") return accounts.accountState(user, session);
    if (route === "credits") return { credits: await creditSummary() };
    if (route === "sender/mailbox") return sender.testMailbox();
    if (route === "platform") return accounts.platformState(user);
  } else {
    const body = await readJson(req);
    const actions: Record<string, () => Promise<unknown>> = {
      "confirm/resend": () => accounts.resendConfirmation(user),
      "password/change": () => accounts.changePassword(user, session, body),
      "sessions/end-others": () => accounts.endOtherSessions(user, session),
      "mfa/start": () => accounts.startMfa(user, body),
      "mfa/enable": () => accounts.enableMfa(user, session, body),
      "mfa/disable": () => accounts.disableMfa(user, body),
      "team/invite": () => accounts.inviteUser(user, body),
      "team/revoke": () => accounts.revokeInvitation(user, body),
      "team/user": () => accounts.updateUser(user, body),
      company: () => accounts.saveCompany(user, body),
      "company/research": () => researchCompany(user, body),
      plan: () => accounts.requestPlan(user, body),
      sender: () => sender.saveSender(user, body),
      "sender/confirm": () => sender.confirmSender(user, body),
      "sender/pause": () => sender.pauseSender(user, body),
      "sender/remove": () => sender.removeSender(user),
      "platform/limits": () => accounts.saveLimits(user, body),
      integration: () => accounts.saveIntegration(user, body),
      "integration/remove": () => accounts.removeIntegration(user, body),
      "platform/company": () => accounts.updateCompany(user, body),
    };
    if (Object.hasOwn(actions, route)) return actions[route]();
  }
  throw new PolicyError("Nicht gefunden.", 404);
}

async function handler(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    if (!multiTenant()) throw new PolicyError("Nicht gefunden.", 404);
    if (req.method !== "GET" && req.headers.get("origin") !== appOrigin())
      throw new PolicyError("Ungültiger Anfrage-Ursprung.", 403);
    const route = (await context.params).path.join("/");
    return NextResponse.json(await inSession(() => handle(req, route)), { headers });
  } catch (error) {
    if (error instanceof PolicyError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof ZodError)
      return NextResponse.json(
        { error: error.issues[0]?.message || "Bitte Eingaben prüfen." },
        { status: 400, headers },
      );
    console.error("Account request failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      { error: "Das hat nicht geklappt. Bitte versuche es nochmals." },
      { status: 500, headers },
    );
  }
}
export { handler as GET, handler as POST };
