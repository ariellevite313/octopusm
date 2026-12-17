/**
 * GET /api/terminal/om-traders?mint= : achats et ventes faits sur OM par les membres d'OM sur ce token (7 derniers jours),
 * avec leur profil (nom, avatar). Le graphique du Terminal les affiche comme des bulles (comme les KOLs ailleurs).
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { createAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const cache = new Map<string, { at: number; v: unknown }>();

export async function GET(req: Request) {
  { const lim = await limited(req, "om-traders", 60); if (lim) return lim; }
  const mint = new URL(req.url).searchParams.get("mint") ?? "";
  if (!MINT.test(mint)) return NextResponse.json({ trades: [] });
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < 30_000) return NextResponse.json(hit.v);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const { data } = await db.from("swaps").select("wallet, side, volume_usd, created_at, signature").eq("traded_mint", mint).gte("created_at", since).order("created_at", { ascending: false }).limit(300);
  const rows = (data ?? []) as { wallet: string; side: string; volume_usd: number | null; created_at: string; signature: string }[];
  const wallets = [...new Set(rows.map((r) => r.wallet))].slice(0, 200);
  const { data: ps } = wallets.length ? await db.from("wallets").select("address, username, display_name, avatar_src").in("address", wallets) : { data: [] };
  const prof = new Map(((ps ?? []) as { address: string; username: string | null; display_name: string | null; avatar_src: string | null }[]).map((p) => [p.address, p]));
  // Ceux qui ont choisi de cacher leurs trades sur les graphiques (paramètre ; colonne de la migration 20270133)
  if (wallets.length) {
    const { data: hid, error: he } = await db.from("wallets").select("address").in("address", wallets).eq("hide_chart_trades", true);
    if (!he) for (const h of (hid ?? []) as { address: string }[]) prof.delete(h.address);
  }
  const v = {
    trades: rows.filter((r) => prof.has(r.wallet)).map((r) => {
      const p = prof.get(r.wallet)!;
      return { wallet: r.wallet, name: p.display_name || p.username || `${r.wallet.slice(0, 4)}…`, username: p.username, avatar: p.avatar_src, side: r.side === "sell" ? "sell" : "buy", usd: r.volume_usd != null ? Number(r.volume_usd) : null, time: Math.floor(Date.parse(r.created_at) / 1000), tx: r.signature };
    }),
  };
  cache.set(mint, { at: Date.now(), v });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return NextResponse.json(v);
}
