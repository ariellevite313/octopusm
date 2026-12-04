/**
 * GET /api/replay?mint=&wallet=&symbol= : de quoi rejouer en vidéo les trades d'un membre d'OM sur un token
 * (achats et ventes faits sur OM, son profil, et ses posts sur ce token : sacs partagés ou posts qui citent $SYMBOL).
 * Les bougies sont lues par le navigateur (GeckoTerminal), comme le graphique du Terminal.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { createAdminClient } from "@/lib/supabase/server";
import { avatarOr } from "@/lib/default-avatar";

export const dynamic = "force-dynamic";
const ADDR = /^([1-9A-HJ-NP-Za-km-z]{32,44}|0x[0-9a-fA-F]{40})$/;

export async function GET(req: Request) {
  { const lim = await limited(req, "replay", 40); if (lim) return lim; }
  const u = new URL(req.url);
  const mint = u.searchParams.get("mint") ?? "";
  const wallet = u.searchParams.get("wallet") ?? "";
  const symbol = (u.searchParams.get("symbol") ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 20);
  if (!ADDR.test(mint) || !ADDR.test(wallet)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const evm = wallet.startsWith("0x");
  const [{ data: sw }, { data: prof }] = await Promise.all([
    db.from("swaps").select("side, volume_usd, created_at").eq("traded_mint", mint)[evm ? "ilike" : "eq"]("wallet", wallet).order("created_at", { ascending: true }).limit(200),
    db.from("wallets").select("username, display_name, avatar_src")[evm ? "ilike" : "eq"]("address", wallet).maybeSingle(),
  ]);
  const trades = ((sw ?? []) as { side: string; volume_usd: number | null; created_at: string }[])
    .filter((t) => Number(t.volume_usd) > 0)
    .map((t) => ({ side: t.side === "sell" ? "sell" : "buy", usd: Number(t.volume_usd), time: Math.floor(Date.parse(t.created_at) / 1000) }));

  // Ses posts sur ce token : sac partagé, ou texte qui cite $SYMBOL
  let posts: { time: number; text: string }[] = [];
  try {
    const q = db.from("posts").select("body, created_at, kind, bag_mint").eq("author", wallet).order("created_at", { ascending: false }).limit(40);
    const { data } = await (symbol ? q.or(`bag_mint.eq.${mint},body.ilike.%$${symbol}%`) : q.eq("bag_mint", mint));
    posts = ((data ?? []) as { body: string | null; created_at: string }[])
      .map((p) => ({ time: Math.floor(Date.parse(p.created_at) / 1000), text: String(p.body ?? "").replace(/\s+/g, " ").trim().slice(0, 180) }))
      .filter((p) => p.text)
      .slice(0, 6)
      .reverse();
  } catch { /* sans posts */ }

  return NextResponse.json({
    trader: { wallet, name: prof?.display_name || prof?.username || `${wallet.slice(0, 4)}…${wallet.slice(-4)}`, avatar: avatarOr(prof?.avatar_src ?? null) },
    trades,
    posts,
  }, { headers: { "Cache-Control": "no-store" } });
}
