/** POST /api/nft/like { mint } : like ou retire le like d'un NFT. Renvoie { liked, likes }. */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { fail, isMint, nftDb } from "@/lib/nft/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-like", 60); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { mint?: unknown };
  if (!isMint(b.mint)) return fail("Invalid NFT");
  const db = nftDb();
  const { data: had } = await db.from("nft_likes").select("mint").eq("mint", b.mint).eq("wallet", s.wallet).maybeSingle();
  if (had) await db.from("nft_likes").delete().eq("mint", b.mint).eq("wallet", s.wallet);
  else await db.from("nft_likes").insert({ mint: b.mint, wallet: s.wallet });
  const { count } = await db.from("nft_likes").select("mint", { count: "exact", head: true }).eq("mint", b.mint);
  return NextResponse.json({ liked: !had, likes: count ?? 0 });
}
