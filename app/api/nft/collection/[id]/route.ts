/**
 * GET /api/nft/collection/[id] : une collection Solana (adresse de la collection).
 * Infos lues sur la chaîne (nom, image, nombre de NFT, détenteurs), stats du marché d'OM (prix plancher, volumes, offres),
 * NFT en vente, ventes récentes (pour l'activité et le graphique), animation de l'avatar et `canEdit` pour l'autorité.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { getCollectionInfo } from "@/lib/nft/market";
import { isMint, nftDb } from "@/lib/nft/server";
import { getRules, floorNow, withSymbols } from "@/lib/nft/rules";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "nft-collection", 60); if (lim) return lim; }
  const { id } = await params;
  if (!isMint(id)) return NextResponse.json({ error: "Invalid collection" }, { status: 400 });
  let info;
  try { info = await getCollectionInfo(id); } catch { return NextResponse.json({ error: "Could not read this collection right now" }, { status: 503 }); }
  if (!info) return NextResponse.json({ error: "Collection not found" }, { status: 404 });

  const db = nftDb();
  const me = await getWalletAddress().catch(() => null);
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [{ data: listings }, { data: sales }, { data: offers }, { data: col }] = await Promise.all([
    db.from("nft_listings").select("id, mint, seller, price, currency, name, image, created_at").eq("collection", id).eq("status", "active").is("reserved_for", null).order("price", { ascending: true }).limit(200),
    db.from("nft_sales").select("mint, seller, buyer, price, currency, name, image, sig, created_at").eq("collection", id).order("created_at", { ascending: false }).limit(300),
    db.from("nft_offers").select("id, mint, buyer, price, currency, created_at, expires_at").eq("collection", id).eq("status", "open").order("price", { ascending: false }).limit(50).then((r: { data: unknown }) => r, () => ({ data: [] })),
    db.from("nft_collections").select("anim").eq("collection", id).maybeSingle().then((r: { data: unknown }) => r, () => ({ data: null })),
  ]);
  const rules = await getRules(id).catch(() => null);
  // Collection lancée sur OM : nombre maximum (fixe), déjà créés, bannière
  const { data: launch } = await db.from("nft_launches").select("collection, creator, name, image, banner, max_supply, minted, reserved, description").eq("collection", id).maybeSingle().then((r: unknown) => r, () => ({ data: null }));

  type L = { mint: string; price: number; currency: string };
  type S = { price: number; currency: string; created_at: string };
  const ls = (listings ?? []) as L[];
  const ss = (sales ?? []) as S[];
  const solFloor = ls.filter((l) => l.currency === "SOL").reduce<number | null>((m, l) => (m == null || Number(l.price) < m ? Number(l.price) : m), null);
  const usdcFloor = ls.filter((l) => l.currency === "USDC").reduce<number | null>((m, l) => (m == null || Number(l.price) < m ? Number(l.price) : m), null);
  const sol = ss.filter((s) => s.currency === "SOL");
  const vol = (rows: S[]) => rows.reduce((t, s) => t + Number(s.price), 0);

  // Likes des NFT en vente
  const mints = ls.map((l) => l.mint);
  const [{ data: likes }, { data: mine }] = await Promise.all([
    mints.length ? db.from("nft_likes").select("mint").in("mint", mints) : Promise.resolve({ data: [] }),
    mints.length && me ? db.from("nft_likes").select("mint").in("mint", mints).eq("wallet", me) : Promise.resolve({ data: [] }),
  ]);
  const count = new Map<string, number>();
  for (const l of (likes ?? []) as { mint: string }[]) count.set(l.mint, (count.get(l.mint) ?? 0) + 1);
  const liked = new Set(((mine ?? []) as { mint: string }[]).map((l) => l.mint));

  return NextResponse.json({
    info: { id, name: info.name, image: info.image, description: info.description, total: info.total, owners: info.owners },
    stats: {
      floorSol: solFloor, floorUsdc: usdcFloor, listed: ls.length,
      vol24Sol: vol(sol.filter((s) => s.created_at >= since)), volSol: vol(sol), sales: ss.length,
      topOffer: ((offers ?? []) as { price: number; currency: string }[])[0] ?? null,
    },
    listings: (await withSymbols(ls)).map((l) => ({ ...l, likes: count.get(l.mint) ?? 0, liked: liked.has(l.mint) })),
    sales: await withSymbols(ss),
    // Règles fixées par l'autorité : token de paiement, plancher en SOL et sa hausse annuelle
    rules: rules ? { payMint: rules.pay_mint, paySymbol: rules.pay_symbol, floorSol: rules.floor_sol, growthPct: rules.growth_pct, floorStart: rules.floor_start, floorNow: floorNow(rules) } : null,
    offers: offers ?? [],
    holders: info.holders,
    anim: (col as { anim?: string } | null)?.anim ?? null,
    canEdit: !!me && info.authorities.includes(me),
    launch: launch ? { collection: launch.collection, name: launch.name, image: launch.image, banner: launch.banner, max_supply: launch.max_supply, minted: launch.minted, reserved: launch.reserved, mine: !!me && launch.creator === me } : null,
  });
}
