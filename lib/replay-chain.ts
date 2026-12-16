/**
 * Trades d'un wallet sur un token Solana lus directement sur la blockchain (gratuit, par le RPC d'OM) :
 * achats et ventes faits n'importe où (Phantom, Axiom, Jupiter, OM…), pour le replay vidéo.
 * On lit l'historique de ses comptes de ce token (même fermés), et on garde les transactions où le token
 * entre contre du SOL / USDC (achat) ou sort contre du SOL / USDC (vente). Les simples transferts sont ignorés.
 */
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";

const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN22 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export type ChainTrade = { side: "buy" | "sell"; tokens: number; usd: number | null; sol: number | null; time: number; sig: string };

const cache = new Map<string, { at: number; trades: ChainTrade[] }>();

function owned(tx: ParsedTransactionWithMeta, owner: string, mint: string, which: "pre" | "post") {
  const list = (which === "pre" ? tx.meta?.preTokenBalances : tx.meta?.postTokenBalances) ?? [];
  return list.filter((b) => b.owner === owner && b.mint === mint).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmountString ?? b.uiTokenAmount.uiAmount ?? 0), 0);
}

/** Achats et ventes du wallet sur ce token (les 150 dernières transactions de ses comptes de ce token au plus). */
export async function chainTrades(wallet: string, mint: string): Promise<ChainTrade[]> {
  const key = `${wallet}:${mint}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.trades;
  const conn = solanaConnection();
  const owner = new PublicKey(wallet), m = new PublicKey(mint);
  const atas = [TOKEN, TOKEN22].map((p) => PublicKey.findProgramAddressSync([owner.toBuffer(), p.toBuffer(), m.toBuffer()], ATA)[0]);
  const sigLists = await Promise.all(atas.map((a) => conn.getSignaturesForAddress(a, { limit: 150 }).catch(() => [])));
  const sigs = [...new Set(sigLists.flat().filter((s) => !s.err).map((s) => s.signature))].slice(0, 150);
  const txs: (ParsedTransactionWithMeta | null)[] = [];
  for (let i = 0; i < sigs.length; i += 10) {
    // Par paquets de 10 ; si le RPC refuse le paquet, une par une (certains RPC n'acceptent pas les lots)
    let part = await conn.getParsedTransactions(sigs.slice(i, i + 10), { maxSupportedTransactionVersion: 0 }).catch(() => null);
    if (!part) {
      part = [];
      for (const sg of sigs.slice(i, i + 10)) {
        part.push(await conn.getParsedTransaction(sg, { maxSupportedTransactionVersion: 0 }).catch(() => null));
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    txs.push(...part);
  }
  const out: ChainTrade[] = [];
  txs.forEach((tx, i) => {
    if (!tx?.meta || tx.meta.err || !tx.blockTime) return;
    const dTok = owned(tx, wallet, mint, "post") - owned(tx, wallet, mint, "pre");
    if (Math.abs(dTok) < 1e-9) return;
    // Ce que le wallet a donné ou reçu en échange : SOL (frais remis), WSOL, USDC, USDT
    const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
    const wi = keys.indexOf(wallet);
    let dSol = wi >= 0 ? (tx.meta.postBalances[wi] - tx.meta.preBalances[wi]) / 1e9 : 0;
    if (wi === 0) dSol += tx.meta.fee / 1e9;
    dSol += owned(tx, wallet, WSOL, "post") - owned(tx, wallet, WSOL, "pre");
    const dUsd = (owned(tx, wallet, USDC, "post") - owned(tx, wallet, USDC, "pre")) + (owned(tx, wallet, USDT, "post") - owned(tx, wallet, USDT, "pre"));
    // Plus de 0,003 SOL : le loyer d'un compte de token créé (0,002 SOL) ne compte pas comme un achat
    const buy = dTok > 0 && (dSol < -0.003 || dUsd < -0.01);
    const sell = dTok < 0 && (dSol > 0.003 || dUsd > 0.01);
    if (!buy && !sell) return; // transfert, airdrop…
    out.push({
      side: buy ? "buy" : "sell",
      tokens: Math.abs(dTok),
      usd: Math.abs(dUsd) > 0.01 ? Math.abs(dUsd) : null,
      sol: Math.abs(dSol) > 0.0005 ? Math.abs(dSol) : null,
      time: tx.blockTime,
      sig: sigs[i],
    });
  });
  out.sort((a, b) => a.time - b.time);
  // Un résultat vide n'est pas gardé (souvent un RPC occupé) : le prochain essai relit la blockchain
  if (out.length) cache.set(key, { at: Date.now(), trades: out });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return out;
}
