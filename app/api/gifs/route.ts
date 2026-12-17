/**
 * GET /api/gifs?q=…&kind=stickers : GIF (ou stickers) de GIPHY pour les posts, réponses et messages (tendances si la recherche est vide).
 * La clé GIPHY reste sur le serveur (GIPHY_API_KEY). Sans clé : { enabled: false } et le bouton GIF ne s'affiche pas.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";

type Giphy = { id: string; images?: Record<string, { url?: string; width?: string; height?: string }> };
type G = { id: string; url: string; preview: string; w: number; h: number; sticker: boolean };
const memo = new Map<string, { at: number; gifs: G[] }>();
const clean = (u?: string) => (u ? u.split("?")[0].replace(/^http:/, "https:") : "");

export async function GET(req: Request) {
  { const lim = await limited(req, "gifs", 60, 60_000); if (lim) return lim; }
  const key = process.env.GIPHY_API_KEY;
  if (!key) return NextResponse.json({ enabled: false, gifs: [] });
  const sp = new URL(req.url).searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 50);
  const kind = sp.get("kind") === "stickers" ? "stickers" : "gifs";
  const url = q
    ? `https://api.giphy.com/v1/${kind}/search?api_key=${key}&q=${encodeURIComponent(q)}&limit=36&rating=pg-13`
    : `https://api.giphy.com/v1/${kind}/trending?api_key=${key}&limit=36&rating=pg-13`;
  const ck = `${kind}:${q.toLowerCase()}`;
  const hit = memo.get(ck);
  if (hit && Date.now() - hit.at < (q ? 300_000 : 900_000)) return NextResponse.json({ enabled: true, gifs: hit.gifs }, { headers: { "Cache-Control": "public, max-age=120" } });
  try {
    // Pas de cache Next ici : une erreur de GIPHY (limite, clé refusée) restait gardée et plus aucun GIF ne s'affichait
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!r.ok) {
      console.warn(`[gifs] GIPHY answered ${r.status} (${kind}${q ? ", search" : ", trending"})`);
      return NextResponse.json({ enabled: true, gifs: hit?.gifs ?? [], error: r.status });
    }
    const j = (await r.json()) as { data?: Giphy[] };
    const gifs = (j.data ?? []).map((g) => {
      const full = g.images?.fixed_height ?? g.images?.downsized ?? g.images?.original;
      const prev = g.images?.fixed_width_small ?? g.images?.fixed_width ?? g.images?.preview_gif ?? full;
      return { id: g.id, url: clean(full?.url), preview: clean(prev?.url), w: Number(full?.width ?? 1), h: Number(full?.height ?? 1), sticker: kind === "stickers" };
    }).filter((g) => /^https:\/\/media\d*\.giphy\.com\/media\//.test(g.url));
    if (gifs.length) { memo.set(ck, { at: Date.now(), gifs }); if (memo.size > 300) memo.delete(memo.keys().next().value!); }
    if (!gifs.length) console.warn(`[gifs] GIPHY gave ${(j.data ?? []).length} items, none usable`);
    return NextResponse.json({ enabled: true, gifs }, { headers: { "Cache-Control": "public, max-age=120" } });
  } catch (e) {
    console.warn(`[gifs] GIPHY unreachable: ${(e as Error).name}`);
    return NextResponse.json({ enabled: true, gifs: hit?.gifs ?? [] });
  }
}
