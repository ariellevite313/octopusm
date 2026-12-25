/**
 * POST /api/swap/record { signature, inputMint, outputMint }
 * Mémorise un swap confirmé. Le serveur relit la transaction : signataire = portefeuille connecté,
 * programme Jupiter présent, montants et frais lus sur la chaîne.
 */
import { NextResponse } from "next/server";
import { solanaConnection } from "@/lib/solana/rpc";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { SOL_MINT, SWAP_FEE_WALLET, USDC_MINT, USDT_MINT, feeMintFor, isMint, tradedMint } from "@/lib/swap/core";
import { holderReceived, swapAmounts } from "@/lib/swap/record";
import { CHILL_SHARE_BPS } from "@/lib/swap/chill";
import { notify } from "@/lib/social/notify";
import { rateHit } from "@/lib/rate-limit";
import { waitTx } from "@/lib/solana/wait-tx";
import { fetchTokenUsd } from "@/lib/launch/onchain-price";
import { boundedUsd, marketPriceOf, recordTrade } from "@/lib/hackathon/record";
import { isOmToken } from "@/lib/swap/server";
import { awardSwapOmero, awardTradeRewards } from "@/lib/trade-rewards";
import { accrueWarrenCashback } from "@/lib/warren-cashback";
import { emitWebhook } from "@/lib/v1/webhooks";

export const dynamic = "force-dynamic";

const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
const JUPITER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const DBC = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN"; // bonding curve des tokens OM (posts « sac »)
const MAX_AGE_MS = 30 * 60 * 1000;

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
  if (!(await rateHit(`swap-record:${who.wallet}`, 60, 60_000))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { signature?: string; inputMint?: string; outputMint?: string; ref?: string };
  if (!b.signature || !SIG.test(b.signature) || !isMint(b.inputMint) || !isMint(b.outputMint)) return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  const { inputMint, outputMint } = b as { inputMint: string; outputMint: string };
  const feeMint = feeMintFor(inputMint, outputMint);
  if (!feeMint) return NextResponse.json({ error: "Unsupported pair" }, { status: 400 });

  const tx = await waitTx(solanaConnection(), b.signature);
  if (!tx || !tx.meta) return NextResponse.json({ error: "Transaction not found yet" }, { status: 404 });
  if (tx.meta.err !== null) return NextResponse.json({ error: "Transaction failed" }, { status: 400 });
  if (!tx.blockTime || Date.now() - tx.blockTime * 1000 > MAX_AGE_MS) return NextResponse.json({ error: "Transaction too old" }, { status: 400 });

  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
  if (keys.get(0)?.toBase58() !== who.wallet) return NextResponse.json({ error: "Not your transaction" }, { status: 403 });
  const programs = tx.transaction.message.compiledInstructions.map((ix) => keys.get(ix.programIdIndex)?.toBase58());
  const viaDbc = !programs.includes(JUPITER) && programs.includes(DBC);
  if (!programs.includes(JUPITER) && !viaDbc) return NextResponse.json({ error: "Not a swap" }, { status: 400 });
  if (viaDbc && !b.ref) return NextResponse.json({ recorded: false }); // les trades de la courbe sont suivis ailleurs

  const a = swapAmounts({
    wallet: who.wallet, feeWallet: SWAP_FEE_WALLET, feeLamports: tx.meta.fee,
    preLamports: tx.meta.preBalances[0], postLamports: tx.meta.postBalances[0],
    preTokens: (tx.meta.preTokenBalances ?? []) as never, postTokens: (tx.meta.postTokenBalances ?? []) as never,
  }, inputMint, outputMint, feeMint);
  if (!a) return NextResponse.json({ error: "Not a swap" }, { status: 400 });
  const keyList = Array.from({ length: keys.length }, (_, i) => keys.get(i)?.toBase58() ?? "");
  // Courbe OM : la part OM arrive en SOL natif sur le portefeuille de la plateforme
  if (viaDbc && a.feeAmount === 0n) {
    a.feeAmount = holderReceived({ holder: SWAP_FEE_WALLET, mint: SOL_MINT, keys: keyList, preBalances: tx.meta.preBalances, postBalances: tx.meta.postBalances, preTokens: [], postTokens: [] });
  }

  const traded = tradedMint(inputMint, outputMint);
  const side = traded === outputMint ? "buy" : "sell";
  const baseMint = traded === outputMint ? inputMint : outputMint;
  const baseRaw = traded === outputMint ? a.inAmount : a.outAmount;
  const sol = await solPriceUsd();
  const toUsd = (mint: string, raw: bigint): number | null =>
    mint === USDC_MINT || mint === USDT_MINT ? Number(raw) / 1e6 : mint === SOL_MINT && sol > 0 ? (Number(raw) / 1e9) * sol : null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  // « Chill ton sac » : part réellement reçue par l'auteur du post (lue sur la chaîne)
  let ref: { post: string; wallet: string; amount: bigint } | null = null;
  if (typeof b.ref === "string" && /^[0-9a-f-]{36}$/i.test(b.ref)) {
    const { data: post } = await db.from("posts").select("id, author, kind, bag_mint").eq("id", b.ref).maybeSingle();
    if (post?.kind === "bag" && post.bag_mint === traded && post.author !== who.wallet) {
      const got = holderReceived({
        holder: post.author, mint: feeMint, keys: keyList,
        preBalances: tx.meta.preBalances, postBalances: tx.meta.postBalances,
        preTokens: (tx.meta.preTokenBalances ?? []) as never, postTokens: (tx.meta.postTokenBalances ?? []) as never,
      });
      // Plafond : la part attendue (0,12 % du montant échangé, +5 % de marge). Un gros virement ajouté à la transaction
      // ne gonfle plus le classement « gagné avec Chill ».
      const cap = baseMint === feeMint ? (baseRaw * BigInt(CHILL_SHARE_BPS) * 105n) / 1_000_000n : got;
      const amount = got < cap ? got : cap;
      if (amount > 0n) ref = { post: post.id, wallet: post.author, amount };
    }
  }

  const { data: inserted, error } = await db.from("swaps").upsert({
    signature: b.signature, wallet: who.wallet, chain: "solana", input_mint: inputMint, output_mint: outputMint,
    in_amount: a.inAmount.toString(), out_amount: a.outAmount.toString(), traded_mint: traded, side,
    om_token: await isOmToken(traded), fee_mint: a.feeAmount > 0n ? feeMint : null, fee_amount: a.feeAmount.toString(),
    fee_usd: a.feeAmount > 0n ? toUsd(feeMint, a.feeAmount) : 0, volume_usd: toUsd(baseMint, baseRaw),
    created_at: new Date(tx.blockTime * 1000).toISOString(),
    ref_post: ref?.post ?? null, ref_wallet: ref?.wallet ?? null, ref_amount: (ref?.amount ?? 0n).toString(),
    ref_usd: ref ? toUsd(feeMint, ref.amount) : null,
  }, { onConflict: "signature", ignoreDuplicates: true }).select("id");
  if (error) { console.error("[swap/record]", error.message); return NextResponse.json({ error: "Could not record" }, { status: 500 }); }
  // Token OM : l'achat ou la vente compte aussi pour les votes du hackathon (la courbe passe par dbc-swap/confirm)
  if (!viaDbc) await recordOmTrade(db, { signature: b.signature, wallet: who.wallet, traded, side, baseMint, tsMs: tx.blockTime * 1000,
    paid: toUsd(baseMint, baseRaw), baseRaw, tokenRaw: traded === outputMint ? a.outAmount : a.inAmount,
    balances: [...(tx.meta.postTokenBalances ?? []), ...(tx.meta.preTokenBalances ?? [])] });
  // OMERO : 1 par dollar échangé (swaps aux frais OM pleins)
  const feeUsd = a.feeAmount > 0n ? toUsd(feeMint, a.feeAmount) : 0;
  const volUsd = toUsd(baseMint, baseRaw);
  if (inserted?.length && feeUsd && volUsd) await awardSwapOmero(db, { txId: b.signature, trader: who.wallet, volumeUsd: volUsd, feeUsd });
  // Cashback $WARREN : 10 % des frais d'OM, envoyé automatiquement en $WARREN
  if (feeUsd && volUsd) await accrueWarrenCashback(db, { txId: b.signature, trader: who.wallet, volumeUsd: volUsd, feeUsd });
  // Parrain (10 % des frais) ou ambassadeur (30 à 50 %) : chaque achat du Terminal compte, comme sur le launchpad.
  // Une seule fois par transaction (clé unique) ; au taux de frais réellement encaissé par OM.
  if (side === "buy" && feeUsd && volUsd) {
    const { data: lt } = await db.from("launchpad_tokens").select("id").eq("mint_address", traded).maybeSingle();
    await awardTradeRewards(db, { chain: "solana", tokenId: lt?.id ?? null, txId: b.signature, trader: who.wallet, volumeUsd: volUsd, tsMs: tx.blockTime * 1000, feeRate: feeUsd / volUsd });
  }
  // Webhook partenaires : gros achat ou vente (1 000 $ et plus)
  if (inserted?.length && volUsd != null && volUsd >= 1000) void emitWebhook("swap.large", { signature: b.signature, chain: "solana", mint: traded, side, volume_usd: Math.round(volUsd), wallet: who.wallet });
  if (ref && inserted?.length) await notify([{ wallet: ref.wallet, kind: "chill", actor: who.wallet, postId: ref.post }]);
  return NextResponse.json({ recorded: true, side, fee: a.feeAmount.toString(), ref: ref ? ref.amount.toString() : "0" });
}

type Bal = { mint: string; uiTokenAmount: { decimals: number } };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recordOmTrade(db: any, p: { signature: string; wallet: string; traded: string; side: "buy" | "sell"; baseMint: string; tsMs: number; paid: number | null; baseRaw: bigint; tokenRaw: bigint; balances: Bal[] }) {
  try {
    const { data: token } = await db.from("launchpad_tokens").select("id").eq("mint_address", p.traded).maybeSingle();
    if (!token) return;
    const dec = (mint: string) => p.balances.find((x) => x.mint === mint)?.uiTokenAmount.decimals;
    const tokenDec = dec(p.traded), baseDec = dec(p.baseMint);
    if (tokenDec == null) return;
    // Payé dans une autre monnaie (WARREN...) : valeur au prix du marché
    const paid = p.paid ?? (baseDec == null ? 0 : (Number(p.baseRaw) / 10 ** baseDec) * ((await fetchTokenUsd(p.baseMint)) ?? 0));
    const tokenAmount = Number(p.tokenRaw) / 10 ** tokenDec;
    const usd = p.side === "buy" ? boundedUsd(paid, tokenAmount, await marketPriceOf(p.traded)) : paid;
    const err = await recordTrade(db, { txId: p.signature, tokenId: token.id, wallet: p.wallet, side: p.side, usd, tokenAmount, tsMs: p.tsMs });
    if (err) console.error("[swap/record] vote", err);
  } catch (e) { console.error("[swap/record] vote", e); }
}
