import { NextRequest, NextResponse } from "next/server";
import { PolicyError } from "@/lib/policy-error";
import { throttle } from "@/lib/tenancy/accounts";
import { multiTenant } from "@/lib/tenancy/context";
import { unsubscribe } from "@/lib/tenancy/sender";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * Abmeldung ohne Anmeldung. Nur POST: Virenscanner und Vorschauen rufen Links
 * mit GET auf und dürfen niemanden abmelden. Mailprogramme nutzen denselben Weg.
 */
export async function POST(req: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  try {
    if (!multiTenant()) throw new PolicyError("Nicht gefunden.", 404);
    const token = req.nextUrl.searchParams.get("t") || "";
    if (token.length < 20 || token.length > 1500) throw new PolicyError("Dieser Abmeldelink ist ungültig.", 404);
    await throttle(`unsubscribe:${req.headers.get("cf-connecting-ip")?.slice(0, 60) || "local"}`, 60, 15);
    return NextResponse.json(await unsubscribe(token), { headers });
  } catch (error) {
    const known = error instanceof PolicyError;
    return NextResponse.json(
      { error: known ? error.message : "Das hat nicht geklappt. Bitte versuche es nochmals." },
      { status: known ? error.status : 500, headers },
    );
  }
}
