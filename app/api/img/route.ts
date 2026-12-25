/**
 * GET /api/img?u=<url> : renvoie une image externe depuis notre domaine, pour pouvoir la dessiner dans un canvas
 * (replay vidéo) sans le « teinter ». Protégé : adresses publiques seulement (pas de réseau interne), images seulement,
 * 3 Mo au plus, redirections vérifiées une à une.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { readMedia } from "@/lib/safe-media";

export const dynamic = "force-dynamic";
const MAX = 3 * 1024 * 1024;

export async function GET(req: Request) {
  { const lim = await limited(req, "img-proxy", 300); if (lim) return lim; }
  const raw = new URL(req.url).searchParams.get("u") ?? "";
  // Lien IPFS : plusieurs passerelles sont essayées (ipfs.io ne sert plus les images)
  const m = await readMedia(raw, { accept: "image/*", max: MAX }).catch(() => null);
  if (!m || !/^image\/(png|jpe?g|webp|gif|avif|svg\+xml)/i.test(m.type)) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(m.bytes), { headers: {
    "Content-Type": m.type, "Cache-Control": "public, max-age=86400, immutable",
    // Une image SVG ne doit jamais exécuter de script
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "X-Content-Type-Options": "nosniff",
  } });
}
