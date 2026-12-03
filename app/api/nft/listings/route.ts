/**
 * GET /api/nft/listings?collection=&seller=&sort=new|low|high&limit= : NFT en vente sur OM.
 * Les ventes réservées (offre acceptée) ne sont pas listées. Chaque NFT vient avec son nombre de likes et `liked` pour le visiteur.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { isMint, nftDb } from "@/lib/nft/server";
import { withSymbols } from "@/lib/nft/rules";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "nft-listings", 90); if (lim) return lim; }
  const u = new URL(req.url);
  const collection = u.searchParams.get("collection");
  const seller = u.searchParams.get("seller");
  const sort = u.searchParams.get("sort") ?? "new";
  const limit = Math.min(60, Math.max(1, Number(u.searchParams.get("limit")) || 40));
  const db = nftDb();
  let q = db.from("nft_listings").select("id, mint, seller, price, currency, standard, name, image, collection, collection_name, created_at").eq("status", "active").is("reserved_for", null);
  if (collection && isMint(collection)) q = q.eq("collection", collection);
  if (seller && isMint(seller)) q = q.eq("seller", seller);
  q = sort === "low" ? q.order("price", { ascending: true }) : sort === "high" ? q.order("price", { ascending: false }) : q.order("created_at", { ascending: false });
  const { data } = await q.limit(limit);
  const rows = await withSymbols((data ?? []) as { mint: string; currency: string }[]);
  const mints = rows.map((r) => r.mint);
  const me = await getWalletAddress().catch(() => null);
  const [{ data: likes }, { data: mine }] = await Promise.all([
    mints.length ? db.from("nft_likes").select("mint").in("mint", mints) : Promise.resolve({ data: [] }),
    mints.length && me ? db.from("nft_likes").select("mint").in("mint", mints).eq("wallet", me) : Promise.resolve({ data: [] }),
  ]);
  const count = new Map<string, number>();
  for (const l of (likes ?? []) as { mint: string }[]) count.set(l.mint, (count.get(l.mint) ?? 0) + 1);
  const liked = new Set(((mine ?? []) as { mint: string }[]).map((l) => l.mint));
  return NextResponse.json({ items: rows.map((r) => ({ ...r, likes: count.get(r.mint) ?? 0, liked: liked.has(r.mint) })) });
}
