// Nur Designvorschau: Anmeldung der erfundenen Testperson ohne Passwort.
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { designPreview } from "@/lib/ai/simulation";
import { tokenHash } from "@/lib/auth";
import { appOrigin, sessionCookieName } from "@/lib/config.mjs";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  if (!designPreview()) return NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });
  if (req.headers.get("origin") !== appOrigin())
    return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const user = await db.user.findUniqueOrThrow({ where: { email: "testperson@vorschau.example" } });
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 8 * 3600000);
  await db.session.create({ data: { id: tokenHash(token), userId: user.id, expiresAt: expires } });
  (await cookies()).set(sessionCookieName(), token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", expires,
  });
  return NextResponse.json({ ok: true });
}
