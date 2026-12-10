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

  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${net}/pools/${pool}/ohlcv/${tf}?${q}`, {
      headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000),
    });
    const body = await r.text();
    // Une réponse vide ou une limite atteinte : on sert l'ancienne version si on l'a
    if (!r.ok && hit) return new NextResponse(hit.body, { status: hit.status, headers: { "Content-Type": "application/json" } });
    if (r.ok) {
      cache.set(key, { at: Date.now(), body, status: 200 });
      if (cache.size > 3000) cache.clear();
    }
    return new NextResponse(body, { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": r.ok ? "public, max-age=15" : "no-store" } });
  } catch {
    if (hit) return new NextResponse(hit.body, { status: hit.status, headers: { "Content-Type": "application/json" } });
    return NextResponse.json({ data: { attributes: { ohlcv_list: [] } } }, { status: 502 });
  }
}
