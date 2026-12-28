import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { tokenHash } from "@/lib/auth";
import { appOrigin, isolatedTestEnvironment, sessionCookieName } from "@/lib/config.mjs";
import { db } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
const hash = (v: string) => createHash("sha256").update(v).digest();
/** Anmeldung als erfundene Testperson. Nur in der isolierten Testversion und nur mit dem privaten Link. */
export async function POST(req: NextRequest) {
  const key = process.env.FINANCE_TEST_KEY || "";
  if (!isolatedTestEnvironment() || process.env.STUDIOONE_FINANCE_PREVIEW !== "true" || key.length < 32) return NextResponse.json({ error: "Nicht gefunden." }, { status: 404, headers });
  if (req.headers.get("origin") !== appOrigin()) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403, headers });
  const body = (await req.json().catch(() => ({}))) as { person?: unknown; key?: unknown };
  if (typeof body.key !== "string" || !timingSafeEqual(hash(body.key), hash(key))) return NextResponse.json({ error: "Bitte den privaten Testlink verwenden." }, { status: 403, headers });
  const user = await db.user.findUnique({ where: { email: `${String(body.person).slice(0, 40)}@testversion.internal` } });
  if (!user) return NextResponse.json({ error: "Testperson nicht gefunden." }, { status: 404, headers });
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 8 * 3600000);
  await db.session.create({ data: { id: tokenHash(token), userId: user.id, expiresAt } });
  (await cookies()).set(sessionCookieName(), token, { httpOnly: true, secure: true, sameSite: "strict", path: "/", expires: expiresAt });
  return NextResponse.json({ ok: true }, { headers });
}
