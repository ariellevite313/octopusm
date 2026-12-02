/** POST /api/nft/report { mint, reason } : signale un NFT (arnaque, copie, contenu interdit). Un signalement par personne et par NFT. */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { fail, isMint, nftDb } from "@/lib/nft/server";

export const dynamic = "force-dynamic";
const REASONS = ["scam", "copy", "illegal", "other"];

export async function POST(req: Request) {
  { const lim = await limited(req, "nft-report", 10); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { mint?: unknown; reason?: unknown };
  if (!isMint(b.mint)) return fail("Invalid NFT");
  const reason = typeof b.reason === "string" && REASONS.includes(b.reason) ? b.reason : "other";
  const db = nftDb();
  const { data: l } = await db.from("nft_listings").select("id").eq("mint", b.mint).eq("status", "active").maybeSingle();
  await db.from("nft_reports").insert({ mint: b.mint, listing_id: l?.id ?? null, reporter: s.wallet, reason }).then(() => {}, () => {});
  return NextResponse.json({ ok: true });
}
