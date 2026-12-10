/**
 * GET /api/swap/token?mint=… : nom, logo, décimales, prix et frais d'un token Solana,
 * plus les soldes (token, SOL, USDC) du portefeuille connecté.
 */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { createAdminClient } from "@/lib/supabase/server";
import { jupTokens } from "@/lib/bags";
import { SOL_MINT, SWAP_FEE_BPS, USDC_MINT, USDT_MINT, WARREN_BASE_MINT, isMint } from "@/lib/swap/core";
import { MAJOR_FEE_BPS, isMajorSolana } from "@/lib/swap/majors";

export const dynamic = "force-dynamic";

/** Solde d'un token. Une panne RPC remonte en erreur (plus de faux « 0 » qui affichait « Insufficient balance »). */
async function tokenBalance(owner: PublicKey, mint: PublicKey): Promise<string> {
  const accs = await solanaConnection().getParsedTokenAccountsByOwner(owner, { mint });
  let raw = 0n;
  for (const a of accs.value) raw += BigInt((a.account.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } }).parsed?.info?.tokenAmount?.amount ?? "0");
  return raw.toString();
}

/** Soldes token, SOL, USDC et USDT du wallet. Un essai raté est relancé une fois ; null si le RPC ne répond toujours pas. */
async function walletBalances(mintPk: PublicKey): Promise<{ token: string; sol: string; usdc: string; usdt: string; warren: string } | null | undefined> {
  const w = await getWalletAddress();
  if (!w || w.startsWith("0x") || mintPk.toBase58() === SOL_MINT) return undefined; // pas de wallet Solana : rien à lire
  const owner = new PublicKey(w);
  const conn = solanaConnection();
  for (let i = 0; i < 2; i++) {
    try {
      const [tok, lamports, usdc, usdt, warren] = await Promise.all([
        tokenBalance(owner, mintPk), conn.getBalance(owner), tokenBalance(owner, new PublicKey(USDC_MINT)), tokenBalance(owner, new PublicKey(USDT_MINT)), tokenBalance(owner, new PublicKey(WARREN_BASE_MINT)),
      ]);
      return { token: tok, sol: String(lamports), usdc, usdt, warren };
    } catch { /* RPC saturé : un second essai, puis null (le navigateur réessaie) */ }
  }
  return null;
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const mint = sp.get("mint") ?? "";
  if (!isMint(mint)) return NextResponse.json({ error: "Invalid token" }, { status: 400 });
  const mintPk = new PublicKey(mint);
  const conn = solanaConnection();

  // Soldes lancés tout de suite, en même temps que les infos du token (avant : les uns après les autres)
  const balP = walletBalances(mintPk);
  if (sp.get("only") === "balances") {
    const b = await balP;
    return NextResponse.json({ balances: b ?? null, balancesFailed: b === null }, { headers: { "Cache-Control": "no-store" } });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const readMint = () => conn.getParsedAccountInfo(mintPk).then((r) => ({ ok: true as const, r }), () => ({ ok: false as const, r: null }));
  const [first, jup, omRes] = await Promise.all([
    readMint(),
    jupTokens([mint]),
    db.from("launchpad_tokens").select("id, name, ticker, logo_url, price_usd, status, pool_address").eq("mint_address", mint).limit(1).maybeSingle(),
  ]);
  // RPC en panne au premier essai : on réessaie une fois avant de conclure
  const got = first.ok ? first : await readMint();
  if (!got.ok) return NextResponse.json({ error: "Network busy, retrying" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const info = got.r;
  const parsed = (info?.value?.data as { parsed?: { type?: string; info?: { decimals?: number } } } | undefined)?.parsed;
  if (parsed?.type !== "mint" || typeof parsed.info?.decimals !== "number") return NextResponse.json({ error: "Token not found" }, { status: 404 });
  const j = jup.get(mint);
  const om = omRes?.data as { id: string; name: string; ticker: string; logo_url: string | null; price_usd: number | null; status: string | null; pool_address: string | null } | null;
  const logo = om?.logo_url ?? j?.icon ?? null;

  const token = {
    mint, decimals: parsed.info.decimals,
    symbol: (om?.ticker ?? j?.symbol ?? mint.slice(0, 4)).slice(0, 16),
    name: (om?.name ?? j?.name ?? mint.slice(0, 4)).slice(0, 40),
    logo: logo && (/^https:\/\//i.test(logo) || /^\/(?!\/)/.test(logo)) ? logo : null,
    price: j?.usdPrice ?? (om?.price_usd != null ? Number(om.price_usd) : null),
    om_id: om?.id ?? null,
    fee_bps: om ? 0 : isMajorSolana(mint) ? MAJOR_FEE_BPS : SWAP_FEE_BPS,
    verified: om ? true : j?.isVerified ?? null,
    /** Token OM encore sur la bonding curve : adresse du pool (le trade passe par la courbe, pas par Jupiter) */
    om_curve: om && ["active", "graduating"].includes(om.status ?? "") && om.pool_address ? om.pool_address : null,
  };

  const b = await balP;
  return NextResponse.json({ token, balances: b ?? null, balancesFailed: b === null }, { headers: { "Cache-Control": "no-store" } });
}
