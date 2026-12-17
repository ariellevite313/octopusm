/**
 * GET /api/img?u=<url> : renvoie une image externe depuis notre domaine, pour pouvoir la dessiner dans un canvas
 * (replay vidéo) sans le « teinter ». Protégé : adresses publiques seulement (pas de réseau interne), images seulement,
 * 3 Mo au plus, redirections vérifiées une à une.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { safeUrl } from "@/lib/link-preview";

export const dynamic = "force-dynamic";
const MAX = 3 * 1024 * 1024;

export async function GET(req: Request) {
  { const lim = await limited(req, "img-proxy", 120); if (lim) return lim; }
  let raw = new URL(req.url).searchParams.get("u") ?? "";
  if (raw.startsWith("ipfs://")) raw = `https://ipfs.io/ipfs/${raw.slice(7)}`;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const u = await safeUrl(raw);
      if (!u) return new NextResponse(null, { status: 400 });
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { Accept: "image/*" } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { raw = new URL(r.headers.get("location")!, u).toString(); continue; }
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !/^image\/(png|jpe?g|webp|gif|avif|svg\+xml)/i.test(type)) return new NextResponse(null, { status: 404 });
      if (Number(r.headers.get("content-length") ?? 0) > MAX) return new NextResponse(null, { status: 413 });
      const buf = await r.arrayBuffer();
      if (buf.byteLength > MAX) return new NextResponse(null, { status: 413 });
      return new NextResponse(buf, { headers: {
        "Content-Type": type, "Cache-Control": "public, max-age=86400, immutable",
        // Une image SVG ne doit jamais exécuter de script
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "X-Content-Type-Options": "nosniff",
      } });
    }
    return new NextResponse(null, { status: 404 });
  } catch { return new NextResponse(null, { status: 404 }); }
}
