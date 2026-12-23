import { db } from "@/lib/db";
import { inOwner } from "@/lib/tenancy/session";
import { publicVideo } from "@/lib/hub/newsletter-video";

export const dynamic = "force-dynamic";

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Minimal public player page for a video linked from a newsletter. */
export async function GET(_req: Request, context: { params: Promise<{ token: string }> }) {
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy":
      "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  };
  try {
    const { token } = await context.params;
    const asset = await inOwner(
      () => db.newsletterVideoShare.findUnique({ where: { token } }),
      () => publicVideo(token),
    );
    const title = escape(asset.name.replace(/\.[a-z0-9]+$/i, ""));
    const html = `<!doctype html><html lang="de-CH"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${title}</title><style>
html,body{margin:0;background:#111;color:#f5f5f5;font-family:Arial,Helvetica,sans-serif}
main{min-height:100vh;display:grid;place-items:center;padding:16px;box-sizing:border-box}
video{width:100%;max-width:1100px;max-height:86vh;background:#000;border-radius:8px}
p{margin:12px 0 0;font-size:14px;opacity:.8;text-align:center}
</style></head><body><main><div><video controls playsinline preload="metadata" src="./${encodeURIComponent(token)}/file"></video>
<p>${title}</p></div></main></body></html>`;
    return new Response(html, { headers });
  } catch {
    return new Response("Video nicht verfügbar.", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
}
