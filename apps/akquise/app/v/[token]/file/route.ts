import { db } from "@/lib/db";
import { inOwner } from "@/lib/tenancy/session";
import { publicVideoBytes } from "@/lib/hub/newsletter-video";

export const dynamic = "force-dynamic";

/** Video file with byte ranges (Safari on iPhone/iPad requires them). */
export async function GET(req: Request, context: { params: Promise<{ token: string }> }) {
  const base = {
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Accept-Ranges": "bytes",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  };
  try {
    const { token } = await context.params;
    const { asset, bytes } = await inOwner(
      () => db.newsletterVideoShare.findUnique({ where: { token } }),
      () => publicVideoBytes(token),
    );
    const total = bytes.length;
    const headers = { ...base, "Content-Type": asset.mime };
    const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
      let end = range[1] && range[2] ? Number(range[2]) : total - 1;
      end = Math.min(end, total - 1);
      if (start > end || start >= total)
        return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${total}` } });
      start = Math.max(0, start);
      return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
        status: 206,
        headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) },
      });
    }
    return new Response(new Uint8Array(bytes), { headers: { ...headers, "Content-Length": String(total) } });
  } catch {
    return new Response("Video nicht verfügbar.", { status: 404, headers: { ...base, "Content-Type": "text/plain; charset=utf-8" } });
  }
}
