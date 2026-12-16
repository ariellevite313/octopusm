/**
 * GET /api/replay?mint=&wallet=&symbol= : de quoi rejouer en vidéo les trades d'un wallet sur un token
 * (achats et ventes faits sur OM et ailleurs, lus sur la blockchain ; son profil ; ses posts sur ce token).
 * Les bougies sont lues par le navigateur (GeckoTerminal), comme le graphique du Terminal.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { createAdminClient } from "@/lib/supabase/server";
import { PublicKey } from "@solana/web3.js";
import { avatarOr } from "@/lib/default-avatar";
import { solanaConnection } from "@/lib/solana/rpc";
import { chainTrades } from "@/lib/replay-chain";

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
    db.from("swaps").select("signature, side, volume_usd, created_at, in_amount, out_amount").eq("traded_mint", mint)[evm ? "ilike" : "eq"]("wallet", wallet).order("created_at", { ascending: true }).limit(200),
    db.from("wallets").select("username, display_name, avatar_src")[evm ? "ilike" : "eq"]("address", wallet).maybeSingle(),
  ]);
  // Vrais montants : jetons reçus (achat) ou vendus (vente), donc le vrai prix d'exécution de chaque trade
  let decimals: number | null = null;
  if (!mint.startsWith("0x")) decimals = await solanaConnection().getTokenSupply(new PublicKey(mint)).then((r) => r.value.decimals).catch(() => null);
  const omRows = (sw ?? []) as { signature: string; side: string; volume_usd: number | null; created_at: string; in_amount: string | number; out_amount: string | number }[];
  const trades: { side: string; usd: number | null; tokens: number | null; price: number | null; time: number }[] = omRows
    .filter((t) => Number(t.volume_usd) > 0)
    .map((t) => {
      const side = t.side === "sell" ? "sell" : "buy";
      const raw = Number(side === "buy" ? t.out_amount : t.in_amount);
      const tokens = decimals != null && raw > 0 ? raw / 10 ** decimals : null;
      const usd = Number(t.volume_usd);
      return { side, usd, tokens, price: tokens ? usd / tokens : null, time: Math.floor(Date.parse(t.created_at) / 1000) };
    });
  // Les trades faits ailleurs (Phantom, Axiom, Jupiter…), lus sur la blockchain ; ceux d'OM ne sont pas comptés deux fois
  if (!evm && !mint.startsWith("0x")) {
    const seen = new Set(omRows.map((r) => r.signature));
    const onChain = await chainTrades(wallet, mint).catch(() => []);
    for (const t of onChain) {
      if (seen.has(t.sig)) continue;
      trades.push({ side: t.side, usd: t.usd, tokens: t.tokens, price: t.usd ? t.usd / t.tokens : null, time: t.time });
    }
    trades.sort((a, b) => a.time - b.time);
  }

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

  if (!trades.length) console.warn("[replay] no trade", { mint, wallet, om: omRows.length });
  return NextResponse.json({
    trader: { wallet, name: prof?.display_name || prof?.username || `${wallet.slice(0, 4)}…${wallet.slice(-4)}`, avatar: avatarOr(prof?.avatar_src ?? null) },
    trades,
    posts,
  }, { headers: { "Cache-Control": "no-store" } });
}
