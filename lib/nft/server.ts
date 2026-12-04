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

/**
 * Ménage des créations et transactions NFT en attente de plus d'une heure (appelé par un cron) :
 *  - un NFT dont la transaction est passée mais n'a pas été enregistrée est ajouté à « nft_created » ;
 *  - sinon, l'image et les métadonnées gardées pour rien sont effacées ;
 *  - la ligne est supprimée (avec la clé du compte NFT qu'elle contenait).
 */
export async function cleanupNftPending(): Promise<number> {
  const db = nftDb();
  const { data } = await db.from("nft_pending").select("id, kind, wallet, mint, used, payload").lt("created_at", new Date(Date.now() - 3600_000).toISOString()).limit(100);
  const rows = (data ?? []) as { id: string; kind: string; wallet: string; mint: string | null; used: boolean; payload: { sig?: string; applied?: boolean; name?: string; image?: string; uri?: string; royaltyBps?: number } | null }[];
  if (!rows.length) return 0;
  const { solanaConnection } = await import("@/lib/solana/rpc");
  for (const r of rows) {
    // Vente ou achat envoyé mais pas encore enregistré : on garde la ligne (elle ne contient aucune clé)
    if (r.kind !== "mint" && r.used && r.payload?.sig && !r.payload?.applied) continue;
    if (r.kind === "mint" && r.mint && !r.payload?.applied) {
      let landed = false;
      if (r.used && r.payload?.sig) {
        const st = await solanaConnection().getSignatureStatus(r.payload.sig, { searchTransactionHistory: true }).catch(() => null);
        landed = !st?.value?.err && (st?.value?.confirmationStatus === "confirmed" || st?.value?.confirmationStatus === "finalized");
      }
      if (landed && r.payload?.image && r.payload?.uri) {
        await db.from("nft_created").upsert({ mint: r.mint, creator: r.wallet, name: r.payload.name ?? "NFT", image: r.payload.image, uri: r.payload.uri, royalty_bps: r.payload.royaltyBps ?? 0, sig: r.payload.sig }, { onConflict: "mint", ignoreDuplicates: true }).then(() => {}, () => {});
      } else if (!landed) {
        const ext = r.payload?.image?.split(".").pop()?.split("?")[0];
        await db.storage.from("nft-media").remove([`${r.wallet}/${r.mint}.json`, ...(ext ? [`${r.wallet}/${r.mint}.${ext}`] : [])]).then(() => {}, () => {});
      }
    }
    await db.from("nft_pending").delete().eq("id", r.id).then(() => {}, () => {});
  }
  return rows.length;
}
