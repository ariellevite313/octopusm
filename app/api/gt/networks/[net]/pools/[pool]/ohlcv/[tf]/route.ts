/**
 * GET /api/gt/networks/:net/pools/:pool/ohlcv/:tf?aggregate=&limit=&currency=&before_timestamp=
 * Relais des bougies GeckoTerminal par le serveur du site, avec cache : les graphiques ne dépendent plus
 * de l'accès direct du navigateur à GeckoTerminal (limites par IP, réseaux qui bloquent, CORS).
 * Même réponse que GeckoTerminal.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; body: string; status: number }>();
const TTL: Record<string, number> = { minute: 20_000, hour: 60_000, day: 300_000 };
const inflight = new Map<string, Promise<{ ok: boolean; status: number; body: string }>>();
// GeckoTerminal limite à environ 30 appels par minute par adresse : on espace un peu les appels et on réessaie après un refus
let lastCall = 0;
async function fetchGecko(url: string): Promise<{ ok: boolean; status: number; body: string }> {
  for (let i = 0; i < 3; i++) {
    const wait = Math.max(0, lastCall + 250 - Date.now());
    lastCall = Date.now() + wait;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
      const body = await r.text();
      if (r.ok) return { ok: true, status: 200, body };
      if (r.status !== 429 && r.status < 500) return { ok: false, status: r.status, body };
    } catch { /* réseau : nouvel essai */ }
    await new Promise((r) => setTimeout(r, 900 * (i + 1)));
  }
  return { ok: false, status: 429, body: "" };
}

export async function GET(req: Request, { params }: { params: Promise<{ net: string; pool: string; tf: string }> }) {
  const { net, pool, tf } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(net) || !/^[A-Za-z0-9_]{20,80}$/.test(pool) || !(tf in TTL)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const u = new URL(req.url);
  const q = new URLSearchParams();
  const agg = u.searchParams.get("aggregate"), lim = u.searchParams.get("limit"), cur = u.searchParams.get("currency"), before = u.searchParams.get("before_timestamp");
  if (agg && /^\d{1,2}$/.test(agg)) q.set("aggregate", agg);
  if (lim && /^\d{1,4}$/.test(lim)) q.set("limit", String(Math.min(1000, Number(lim))));
  q.set("currency", cur === "token" ? "token" : "usd");
  if (before && /^\d{9,11}$/.test(before)) q.set("before_timestamp", before);
  const key = `${net}/${pool}/${tf}?${q}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL[tf]) {
    return new NextResponse(hit.body, { status: hit.status, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=15" } });
  }
  { const lim2 = await limited(req, "gt-ohlcv", 120, 60_000); if (lim2) return lim2; }

  // Une seule demande à GeckoTerminal par graphique à la fois, même si beaucoup de gens l'ouvrent ensemble
  let job = inflight.get(key);
  if (!job) {
    job = fetchGecko(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${tf}?${q}`).finally(() => inflight.delete(key));
    inflight.set(key, job);
  }
  const res = await job;
  if (res.ok) {
    cache.set(key, { at: Date.now(), body: res.body, status: 200 });
    if (cache.size > 3000) cache.delete(cache.keys().next().value as string);
    return new NextResponse(res.body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=15" } });
  }
  // GeckoTerminal occupé (trop d'appels) : dernière version connue, même ancienne, sinon une liste vide que le navigateur sait relire
  if (hit) return new NextResponse(hit.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Stale": "1" } });
  return NextResponse.json({ data: { attributes: { ohlcv_list: [] } }, busy: true }, { status: res.status === 429 ? 503 : 502, headers: { "Cache-Control": "no-store" } });
}
