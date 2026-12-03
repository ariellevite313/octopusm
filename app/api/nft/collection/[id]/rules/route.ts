/**
 * POST /api/nft/collection/[id]/rules { payMint?, floorSol?, growthPct? } : l'autorité de la collection fixe
 *  - le token de paiement accepté en plus de SOL et USDC (adresse d'un token SPL, ou null pour l'enlever) ;
 *  - le prix plancher en SOL et sa hausse par an (en %). Aucune vente sous ce plancher sur OM.
 * Le plancher et la hausse ne peuvent que monter : les détenteurs sont protégés. Changer le plancher repart d'aujourd'hui.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getCollectionInfo } from "@/lib/nft/market";
import { fail, isMint, nftDb, solanaSession } from "@/lib/nft/server";
import { floorNow, getRules, usdOf } from "@/lib/nft/rules";
import { solanaConnection } from "@/lib/solana/rpc";
import { PublicKey } from "@solana/web3.js";

export const dynamic = "force-dynamic";

async function symbolOf(mint: string): Promise<string | null> {
  const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { baseToken?: { address?: string; symbol?: string } }[] | null;
  const p = Array.isArray(j) ? j.find((x) => x.baseToken?.address === mint) : null;
  return p?.baseToken?.symbol?.slice(0, 12) ?? null;
}

/** GET : règles de la collection et plancher du moment (pour la mise en vente). Aussi : SOL nécessaire pour payer une vente dans le token. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isMint(id)) return fail("Invalid collection");
  const r = await getRules(id).catch(() => null);
  const out: Record<string, unknown> = { rules: r ? { payMint: r.pay_mint, paySymbol: r.pay_symbol, floorSol: r.floor_sol, growthPct: r.growth_pct, floorNow: floorNow(r) } : null };
  // ?convert=<listingId> : combien de SOL échanger pour payer cette vente dans son token (avec 3 % de marge)
  const lid = new URL(req.url).searchParams.get("convert");
  if (lid && /^[0-9a-f-]{36}$/i.test(lid)) {
    const { data: l } = await nftDb().from("nft_listings").select("price, currency, collection, status").eq("id", lid).maybeSingle();
    if (l && l.status === "active" && l.collection === id && l.currency !== "SOL") {
      const [a, b] = await Promise.all([usdOf(l.currency), usdOf("SOL")]);
      if (a != null && b != null) out.convert = { solNeeded: Math.ceil((Number(l.price) * a / b) * 1.03 * 1e9) / 1e9, mint: l.currency === "USDC" ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" : l.currency === "OMUSD" ? process.env.NEXT_PUBLIC_OMUSD_MINT : l.currency };
    }
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "nft-collection-rules", 20); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const { id } = await params;
  if (!isMint(id)) return fail("Invalid collection");
  const b = (await req.json().catch(() => ({}))) as { payMint?: unknown; floorSol?: unknown; growthPct?: unknown };
  const info = await getCollectionInfo(id).catch(() => null);
  if (!info) return fail("Collection not found", 404);
  if (!info.authorities.includes(s.wallet)) return fail("Only the collection owner can change this", 403);

  const old = await getRules(id);
  const row: Record<string, unknown> = { collection: id, updated_by: s.wallet, updated_at: new Date().toISOString() };

  if (b.payMint !== undefined) {
    if (b.payMint === null || b.payMint === "") { row.pay_mint = null; row.pay_symbol = null; }
    else {
      if (!isMint(b.payMint)) return fail("Invalid token address");
      const acc = await solanaConnection().getAccountInfo(new PublicKey(b.payMint)).catch(() => null);
      const owner = acc?.owner.toBase58();
      if (!acc || (owner !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" && owner !== "TokenzQdBNbLqP5VEhdkAS6EPFLC1PR4zQ8nTDZXQZo")) return fail("This address is not a Solana token");
      row.pay_mint = b.payMint;
      row.pay_symbol = await symbolOf(b.payMint);
    }
  }
  if (b.floorSol !== undefined || b.growthPct !== undefined) {
    const floor = b.floorSol === undefined ? old?.floor_sol ?? null : Number(b.floorSol);
    const growth = b.growthPct === undefined ? old?.growth_pct ?? 0 : Number(b.growthPct);
    if (floor != null && (!Number.isFinite(floor) || floor <= 0 || floor > 1_000_000)) return fail("Invalid minimum price");
    if (!Number.isFinite(growth) || growth < 0 || growth > 100) return fail("The yearly rise must be between 0 and 100%");
    // Jamais plus bas qu'aujourd'hui : ni le plancher du moment, ni la hausse
    const cur = old ? floorNow(old) : null;
    if (cur != null && (floor == null || floor + 1e-9 < cur)) return fail(`The minimum price can only go up (now ${cur} SOL)`);
    if (old && growth + 1e-9 < old.growth_pct) return fail(`The yearly rise can only go up (now ${old.growth_pct}%)`);
    row.floor_sol = floor;
    row.growth_pct = growth;
    // Nouveau plancher : la hausse repart d'aujourd'hui ; hausse seule changée : même départ
    if (b.floorSol !== undefined || !old) row.floor_start = new Date().toISOString();
  }
  const { error } = await nftDb().from("nft_collection_rules").upsert(row, { onConflict: "collection" });
  if (error) return fail("Could not update right now", 500);
  return NextResponse.json({ ok: true });
}
