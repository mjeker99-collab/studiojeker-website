import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { requireUser } from "@/lib/auth";
import { appOrigin } from "@/lib/config.mjs";
import { PolicyError } from "@/lib/policy";
import { financeEnabled } from "@/lib/finance/context";
import { documentPdf } from "@/lib/finance/documents";
import { billOrder, createDueRecurring, invoiceAction, saveInvoice, saveRecurring } from "@/lib/finance/invoices";
import { accessList, archiveItem, auditList, createCustomer, importCustomers, saveBilling, saveItem, saveSettings, setAccess } from "@/lib/finance/master";
import { financeDashboard, financeExport, financeState } from "@/lib/finance/overview";
import { offerAction, orderAction, saveOffer, saveOrder } from "@/lib/finance/sales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" };
const missing = () => new PolicyError("Nicht gefunden.", 404);

async function read(req: NextRequest, max: number) {
  if (Number(req.headers.get("content-length") || 0) > max) throw new PolicyError("Anfrage zu gross.", 413);
  const text = await req.text();
  if (Buffer.byteLength(text) > max) throw new PolicyError("Anfrage zu gross.", 413);
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new PolicyError("Ungültige Anfrage.");
  }
}
async function get(req: NextRequest, userId: string, path: string[]) {
  const [area, id, sub] = path;
  const query = req.nextUrl.searchParams;
  if (path.length === 1) {
    if (area === "state") return financeState(userId);
    if (area === "dashboard") return financeDashboard(userId, { from: query.get("from"), to: query.get("to"), customer: query.get("customer") || undefined });
    if (area === "access") return accessList(userId);
    if (area === "audit") return auditList(userId, query.get("entity") || undefined);
  }
  if (area === "documents" && path.length === 3) {
    const version = query.get("version") ? Number(query.get("version")) : undefined;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw missing();
    const { pdf, name } = await documentPdf(userId, id.toUpperCase(), sub, version);
    const disposition = query.get("download") ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(pdf), {
      headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(`${name}.pdf`)}` },
    });
  }
  if (area === "export" && path.length === 2) {
    const { text, name } = await financeExport(userId, id);
    return new NextResponse(text, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` } });
  }
  throw missing();
}
async function post(userId: string, path: string[], body: unknown) {
  const [area, id, action] = path;
  if (path.length > 3) throw missing();
  switch (area) {
    case "offers": return action ? offerAction(userId, id, action, body) : saveOffer(userId, body, id);
    case "orders": return action === "bill" ? billOrder(userId, id, body) : action ? orderAction(userId, id, action, body) : saveOrder(userId, body, id);
    case "invoices": return action ? invoiceAction(userId, id, action, body) : saveInvoice(userId, body, id);
    case "recurring": return id === "due" ? createDueRecurring(userId) : saveRecurring(userId, body, id);
    case "items": return action === "archive" ? archiveItem(userId, id, body) : action ? Promise.reject(missing()) : saveItem(userId, body, id);
    case "customers": return id === "import" ? importCustomers(userId, body) : id ? saveBilling(userId, id, body) : createCustomer(userId, body);
    case "settings": return saveSettings(userId, body);
    case "access": return setAccess(userId, body);
    default: throw missing();
  }
}
async function handler(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    if (!financeEnabled()) throw missing();
    const { path } = await context.params;
    if (req.method !== "GET" && req.headers.get("origin") !== appOrigin()) throw new PolicyError("Ungültiger Anfrage-Ursprung.", 403);
    const user = await requireUser();
    const result = req.method === "GET" ? await get(req, user.id, path) : await post(user.id, path, await read(req, path[1] === "import" ? 2_200_000 : 400_000));
    return result instanceof NextResponse ? result : NextResponse.json(result, { headers });
  } catch (error) {
    const fail = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers });
    if (error instanceof PolicyError) return fail(error.message, error.status);
    if (error instanceof ZodError) {
      const texts = [...new Set(error.issues.map((i) => (/[äöü]|\.$/.test(i.message) && !/^(Invalid|Too|Unrecognized)/.test(i.message) ? i.message : `Eingabe prüfen: ${i.path.join(".") || "Anfrage"}`)))];
      return fail(texts.join(" "), 400);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return fail("Dieser Eintrag besteht bereits.", 409);
    // Nur die Art des Fehlers: Belege, Namen und Beträge gehören nicht ins Serverprotokoll.
    console.error("Finance request failed", error instanceof Error ? error.name : "UnknownError");
    return fail("Das hat nicht geklappt. Bitte erneut versuchen.", 500);
  }
}
export { handler as GET, handler as POST };
