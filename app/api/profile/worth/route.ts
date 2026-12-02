/**
 * GET /api/profile/worth?wallet=… : combien un profil a dans son portefeuille, en dollars, et la variation sur 24 h.
 * Public (les soldes on-chain le sont), limité et gardé 60 s par adresse.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { limited } from "@/lib/limit";
import { walletWorth, type WalletWorth } from "@/lib/wallet-worth";

export const dynamic = "force-dynamic";
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const cache = new Map<string, { at: number; v: WalletWorth }>();

export async function GET(req: Request) {
  { const lim = await limited(req, "profile-worth", 60, 60_000); if (lim) return lim; }
  const wallet = (new URL(req.url).searchParams.get("wallet") ?? "").trim();
  if (!SOL.test(wallet) && !EVM.test(wallet)) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  const key = wallet.startsWith("0x") ? wallet.toLowerCase() : wallet;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return NextResponse.json(hit.v);
  try {
    const v = await walletWorth(wallet, createAdminClient());
    cache.set(key, { at: Date.now(), v });
    if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
    return NextResponse.json(v);
  } catch {
    return NextResponse.json({ error: "Could not read the wallet right now" }, { status: 502 });
  }
}
