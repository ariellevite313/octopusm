/** Aides communes aux routes du marché NFT. */
import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import type { Currency } from "@/lib/nft/market";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const nftDb = () => createAdminClient() as any;

export const isMint = (s: unknown): s is string => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
export const isCurrency = (s: unknown): s is Currency => s === "SOL" || s === "USDC" || (s === "OMUSD" && !!process.env.NEXT_PUBLIC_OMUSD_MINT);
/** Prix accepté : plus de 0, au plus 10 millions, 6 décimales au plus. */
export function parsePrice(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) return null;
  return Math.round(n * 1e6) / 1e6;
}

/** Wallet Solana de la session (les achats et ventes de NFT ne se font pas pour un agent). */
export async function solanaSession(): Promise<{ wallet: string } | { error: NextResponse }> {
  const s = await requireWallet();
  if ("error" in s) return s;
  if (s.wallet.startsWith("0x")) return { error: NextResponse.json({ error: "NFTs are available for Solana wallets only" }, { status: 400 }) };
  return s;
}

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Notification NFT (offre reçue, offre acceptée, NFT vendu). Ne lève jamais d'erreur. */
export async function notifyNft(wallet: string, actor: string, data: { event: "offer" | "offer_accepted" | "sold"; mint: string; name: string; price: number; currency: string }) {
  if (!wallet || wallet === actor) return;
  try { await nftDb().from("notifications").insert({ wallet, kind: "nft", actor, data }); } catch { /* sans effet */ }
}
