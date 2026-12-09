/**
 * GET /api/gifs?q=… : GIF de GIPHY pour les réponses (tendances si la recherche est vide).
 * La clé GIPHY reste sur le serveur (GIPHY_API_KEY). Sans clé : { enabled: false } et le bouton GIF ne s'affiche pas.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";

type Giphy = { id: string; images?: Record<string, { url?: string; width?: string; height?: string }> };
const clean = (u?: string) => (u ? u.split("?")[0].replace(/^http:/, "https:") : "");

export async function GET(req: Request) {
  { const lim = await limited(req, "gifs", 60, 60_000); if (lim) return lim; }
  const key = process.env.GIPHY_API_KEY;
  if (!key) return NextResponse.json({ enabled: false, gifs: [] });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 50);
  const url = q
    ? `https://api.giphy.com/v1/gifs/search?api_key=${key}&q=${encodeURIComponent(q)}&limit=30&rating=pg-13`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${key}&limit=30&rating=pg-13`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: q ? 300 : 900 } });
    if (!r.ok) return NextResponse.json({ enabled: true, gifs: [] });
    const j = (await r.json()) as { data?: Giphy[] };
    const gifs = (j.data ?? []).map((g) => {
      const full = g.images?.fixed_height ?? g.images?.downsized;
      const prev = g.images?.fixed_width_small ?? g.images?.fixed_width ?? full;
      return { id: g.id, url: clean(full?.url), preview: clean(prev?.url), w: Number(full?.width ?? 1), h: Number(full?.height ?? 1) };
    }).filter((g) => /^https:\/\/media\d*\.giphy\.com\/media\//.test(g.url));
    return NextResponse.json({ enabled: true, gifs }, { headers: { "Cache-Control": "public, max-age=120" } });
  } catch {
    return NextResponse.json({ enabled: true, gifs: [] });
  }
}
