/**
 * POST /api/launchpad/dbc-swap/confirm  { txSignature, poolAddress }
 * Après un achat Solana : relit la transaction sur la chaîne et verse les gains du parrain / du post.
 * Rien n'est cru du client : le wallet vient de la session, le montant vient de la chaîne.
 */
import { NextResponse } from "next/server";
import { solanaConnection } from "@/lib/solana/rpc";
import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { awardTradeRewards, SOL_PLATFORM_RATE } from "@/lib/trade-rewards";
import { waitTx } from "@/lib/solana/wait-tx";
import { recordTrade } from "@/lib/hackathon/record";
import { rateHit } from "@/lib/rate-limit";
import { fetchTokenUsd } from "@/lib/launch/onchain-price";

const WSOL = "So11111111111111111111111111111111111111112";
const MAX_AGE_MS = 30 * 60 * 1000;
const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

async function solPriceUsd(): Promise<number> {
  try {
    const r = await fetch("https://api.coinbase.com/v2/prices/SOL-USD/spot", { signal: AbortSignal.timeout(4000) });
    return Number(((await r.json()) as { data?: { amount?: string } }).data?.amount) || 0;
  } catch { return 0; }
}

export async function POST(req: Request) {
  const who = await requireWallet();
  if ("error" in who) return who.error;
  // Chaque appel relit une transaction sur le RPC payant : limite par compte
  if (!(await rateHit(`dbc-confirm:${who.wallet}`, 40, 60_000))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  try {
    const { txSignature, poolAddress } = (await req.json()) as { txSignature?: string; poolAddress?: string };
    if (!txSignature || !SIG.test(txSignature) || !poolAddress) return NextResponse.json({ error: "Missing fields" }, { status: 400 });
    let poolPk: PublicKey;
    try { poolPk = new PublicKey(poolAddress); } catch { return NextResponse.json({ error: "Invalid pool" }, { status: 400 }); }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as any;
    const { data: token } = await db.from("launchpad_tokens").select("id, sol_fee_tier, mint_address").eq("pool_address", poolAddress).maybeSingle();
    if (!token) return NextResponse.json({ error: "Unknown token" }, { status: 404 });

    const conn = solanaConnection();
    const tx = await waitTx(conn, txSignature);
    if (!tx || !tx.meta) return NextResponse.json({ error: "Transaction not found yet" }, { status: 404 });
    if (tx.meta.err !== null) return NextResponse.json({ error: "Transaction failed" }, { status: 400 });
    if (!tx.blockTime || Date.now() - tx.blockTime * 1000 > MAX_AGE_MS) return NextResponse.json({ error: "Transaction too old" }, { status: 400 });

    const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
    // 1) Le trader est bien celui qui a signé (premier compte = payeur)
    if (keys.get(0)?.toBase58() !== who.wallet) return NextResponse.json({ error: "Not your transaction" }, { status: 403 });

    // 2) La transaction appelle bien le programme propriétaire de ce pool
    const poolInfo = await conn.getAccountInfo(poolPk);
    if (!poolInfo) return NextResponse.json({ error: "Pool not found" }, { status: 404 });
    const ixs = tx.transaction.message.compiledInstructions;
    const callsProgram = ixs.some((ix) => keys.get(ix.programIdIndex)?.equals(poolInfo.owner));
    const touchesPool = Array.from({ length: keys.length }, (_, i) => keys.get(i)).some((k) => k?.equals(poolPk));
    if (!callsProgram || !touchesPool) return NextResponse.json({ error: "Not a swap on this pool" }, { status: 400 });

    // 3) Montant réel payé = variation du coffre « quote » du pool (en SOL)
    const { DynamicBondingCurveClient } = await import("@meteora-ag/dynamic-bonding-curve-sdk");
    const pool = await new DynamicBondingCurveClient(conn, "confirmed").state.getPool(poolPk);
    if (!pool) return NextResponse.json({ error: "Pool not found" }, { status: 404 });
    const vault = (pool.poolState.quoteVault as PublicKey).toBase58();
    let idx = -1;
    for (let i = 0; i < keys.length; i++) if (keys.get(i)?.toBase58() === vault) { idx = i; break; }
    if (idx < 0) return NextResponse.json({ rewarded: false });
    const pre = tx.meta.preTokenBalances?.find((b) => b.accountIndex === idx);
    const post = tx.meta.postTokenBalances?.find((b) => b.accountIndex === idx);
    // Pools dans une autre monnaie (actions xStocks, DOGE, PEPE, CLT) : le trade et les votes sont enregistrés, sans gains
    if (!post) return NextResponse.json({ rewarded: false });
    const inSol = post.mint === WSOL;
    const delta = Number(BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? "0")) / 10 ** post.uiTokenAmount.decimals;
    if (!(delta !== 0)) return NextResponse.json({ rewarded: false });

    const price = inSol ? await solPriceUsd() : (await fetchTokenUsd(post.mint)) ?? 0;
    if (!(price > 0)) return NextResponse.json({ error: "Price unavailable, retry" }, { status: 503 });

    // Historique des achats et ventes (base des votes du hackathon) : montant payé lu sur la chaîne,
    // tokens reçus ou vendus = variation du solde du wallet signataire.
    const mint = token.mint_address as string | null;
    if (mint) {
      const bal = (list: typeof tx.meta.postTokenBalances) =>
        (list ?? []).filter((b) => b.mint === mint && b.owner === who.wallet).reduce((n, b) => n + Number(b.uiTokenAmount.uiAmountString ?? 0), 0);
      const tokenDelta = bal(tx.meta.postTokenBalances) - bal(tx.meta.preTokenBalances);
      if (tokenDelta !== 0 && Math.sign(tokenDelta) === Math.sign(delta)) {
        const tradeErr = await recordTrade(db, {
          txId: txSignature, tokenId: token.id, wallet: who.wallet, side: delta > 0 ? "buy" : "sell",
          usd: Math.abs(delta) * price, tokenAmount: Math.abs(tokenDelta), tsMs: tx.blockTime * 1000,
        });
        if (tradeErr) {
          console.error("[dbc-swap/confirm] token_trades:", tradeErr);
          return NextResponse.json({ error: "Could not record, retry" }, { status: 503 });
        }
      }
    }
    if (!(delta > 0) || !inSol) return NextResponse.json({ rewarded: false }); // vente, ou pool hors SOL : pas de gain
    const r = await awardTradeRewards(db, {
      chain: "solana", tokenId: token.id, txId: txSignature, trader: who.wallet, volumeUsd: delta * price, tsMs: tx.blockTime * 1000,
      feeRate: token.sol_fee_tier === "low" ? SOL_PLATFORM_RATE.low : SOL_PLATFORM_RATE.standard,
    });
    return NextResponse.json({ rewarded: r.referral + r.post > 0 });
  } catch (e) {
    console.error("[dbc-swap/confirm]", e);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
