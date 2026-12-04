/**
 * GET /api/nft/mine : les NFT Solana du compte connecté (API DAS du RPC configuré, côté serveur).
 * Le wallet vient de la session, jamais de la requête. Réservé à Solana.
 */
import { NextResponse } from "next/server";
import { requireWallet } from "@/lib/social/session";
import { createAdminClient } from "@/lib/supabase/server";
import { withSymbols } from "@/lib/nft/rules";

export const dynamic = "force-dynamic";

type Asset = {
  id: string; interface?: string; compression?: { compressed?: boolean };
  content?: { metadata?: { name?: string }; links?: { image?: string }; files?: { uri?: string; cdn_uri?: string }[] };
  grouping?: { group_key: string; group_value: string; collection_metadata?: { name?: string } }[];
};

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (s.wallet.startsWith("0x")) return NextResponse.json({ error: "NFTs are available for Solana wallets only", items: [] }, { status: 400 });
  const rpc = process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL;
  if (!rpc) return NextResponse.json({ error: "NFT reading is not configured", items: [] }, { status: 503 });
  try {
    const res = await fetch(rpc, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetsByOwner", params: { ownerAddress: s.wallet, page: 1, limit: 1000, sortBy: { sortBy: "created", sortDirection: "desc" }, displayOptions: { showFungible: false } } }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j || j.error) return NextResponse.json({ error: "NFT reading is not supported by the current RPC", items: [] }, { status: 503 });
    const raw = (j.result?.items ?? []) as Asset[];
    // Les pNFT (règles d'échange) ne sont pas encore vendables sur OM : on ne les montre pas
    const items = raw
      .filter((a) => a.interface === "V1_NFT" || a.interface === "MplCoreAsset")
      .map((a) => {
        const original = a.content?.links?.image ?? a.content?.files?.[0]?.uri ?? null;
        // Un GIF passé par le cache perd son animation : on garde l'original
        const gif = !!original && /\.gif(\?|$)/i.test(original);
        return {
          mint: a.id,
          name: String(a.content?.metadata?.name ?? "NFT").slice(0, 60),
          image: gif ? original : (a.content?.files?.[0]?.cdn_uri ?? original),
          collection: a.grouping?.find((g) => g.group_key === "collection")?.group_value ?? null,
          compressed: !!a.compression?.compressed,
        };
      });
    // NFT créés sur OM ces dernières heures, pas encore vus par le lecteur de la chaîne
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db0 = createAdminClient() as any;
    const { data: fresh } = await db0.from("nft_created").select("mint, name, image").eq("creator", s.wallet).gte("created_at", new Date(Date.now() - 6 * 3600_000).toISOString()).order("created_at", { ascending: false }).limit(20).then((r: unknown) => r, () => ({ data: [] }));
    const seen = new Set(items.map((i) => i.mint));
    for (const f of ((fresh ?? []) as { mint: string; name: string; image: string }[]).reverse()) {
      if (!seen.has(f.mint)) items.unshift({ mint: f.mint, name: f.name.slice(0, 60), image: f.image, collection: null, compressed: false });
    }
    // Ventes en cours sur OM et offres reçues, pour chaque NFT du wallet
    const mints = items.map((i) => i.mint);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as any;
    const [{ data: ls }, { data: os }] = mints.length ? await Promise.all([
      db.from("nft_listings").select("id, mint, price, currency, reserved_for").eq("seller", s.wallet).eq("status", "active").in("mint", mints),
      db.from("nft_offers").select("mint").eq("owner", s.wallet).eq("status", "open").in("mint", mints),
    ]).catch(() => [{ data: [] }, { data: [] }]) : [{ data: [] }, { data: [] }];
    const lmap = new Map((await withSymbols((ls ?? []) as { mint: string; currency: string }[])).map((l) => [l.mint, l]));
    const ocount = new Map<string, number>();
    for (const o of (os ?? []) as { mint: string }[]) ocount.set(o.mint, (ocount.get(o.mint) ?? 0) + 1);
    return NextResponse.json({ items: items.map((i) => ({ ...i, listing: lmap.get(i.mint) ?? null, offers: ocount.get(i.mint) ?? 0 })) });
  } catch {
    return NextResponse.json({ error: "Could not read your NFTs right now", items: [] }, { status: 503 });
  }
}
