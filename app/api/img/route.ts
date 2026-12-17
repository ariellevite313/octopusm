/**
 * GET /api/img?u=<url> : renvoie une image externe depuis notre domaine, pour pouvoir la dessiner dans un canvas
 * (replay vidéo) sans le « teinter ». Protégé : adresses publiques seulement (pas de réseau interne), images seulement,
 * 3 Mo au plus, redirections vérifiées une à une.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { pinnedFetch, safeUrl } from "@/lib/link-preview";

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
      // Connexion revérifiée (contre le DNS rebinding), chaque redirection repasse par safeUrl
      const r = await pinnedFetch(u, { timeoutMs: 8000, headers: { Accept: "image/*" } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { await r.body?.cancel().catch(() => {}); raw = new URL(r.headers.get("location")!, u).toString(); continue; }
      const type = r.headers.get("content-type") ?? "";
      if (!r.ok || !/^image\/(png|jpe?g|webp|gif|avif|svg\+xml)/i.test(type)) { await r.body?.cancel().catch(() => {}); return new NextResponse(null, { status: 404 }); }
      if (Number(r.headers.get("content-length") ?? 0) > MAX) { await r.body?.cancel().catch(() => {}); return new NextResponse(null, { status: 413 }); }
      // Lecture limitée : on coupe dès que la taille dépasse (un serveur peut mentir sur content-length)
      const reader = r.body!.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX) { await reader.cancel().catch(() => {}); return new NextResponse(null, { status: 413 }); }
        chunks.push(value);
      }
      const out = new Uint8Array(new ArrayBuffer(size));
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.byteLength; }
      const buf = out.buffer as ArrayBuffer;
      return new NextResponse(buf, { headers: {
        "Content-Type": type, "Cache-Control": "public, max-age=86400, immutable",
        // Une image SVG ne doit jamais exécuter de script
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "X-Content-Type-Options": "nosniff",
      } });
    }
    return new NextResponse(null, { status: 404 });
  } catch { return new NextResponse(null, { status: 404 }); }
}
