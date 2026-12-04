"use client";
/**
 * Navigateur : demande au serveur la transaction NFT (vente, retrait, achat), la fait signer par le wallet
 * (le wallet signe en premier), puis la renvoie au serveur qui l'envoie et enregistre le résultat.
 */
import { Transaction } from "@solana/web3.js";
import { getProviderByType, type WalletType } from "@/lib/wallet/adapters";
import { OPEN_IN_WALLET_MSG, openInWalletBrowser } from "@/lib/wallet/sign-fallback";

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string; pending?: boolean };
  if (!r.ok && r.status !== 202) throw new Error(j.error ?? "Something went wrong, please try again");
  return j;
}

export type NftTxResult = { signature?: string; listingId?: string; done?: boolean; pending?: boolean; mint?: string };

/** kind : "list" { mint, price, currency, offerId? } · "cancel" { listingId } · "buy" { listingId } */
export async function nftTx(kind: "list" | "cancel" | "buy" | "create", body: Record<string, unknown> | FormData, walletType: WalletType | null): Promise<NftTxResult> {
  // Le wallet doit pouvoir signer avant qu'on envoie quoi que ce soit (sinon l'image partirait pour rien)
  const provider = walletType ? getProviderByType(walletType) : null;
  if (!provider || typeof provider.signTransaction !== "function") {
    if (walletType === "privy") throw new Error("Your wallet is still loading, please try again in a moment");
    // Mobile sans wallet injecté : la page s'ouvre dans le navigateur du wallet
    if (walletType && openInWalletBrowser(walletType)) {
      // Si l'app du wallet ne s'ouvre pas, on rend la main au bout de 15 s
      return new Promise<NftTxResult>((_, reject) => setTimeout(() => reject(new Error(OPEN_IN_WALLET_MSG)), 15_000));
    }
    throw new Error(OPEN_IN_WALLET_MSG);
  }
  const prep = body instanceof FormData
    ? await fetch(`/api/nft/${kind}`, { method: "POST", body }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "Something went wrong, please try again"); return j as { id?: string; tx?: string; done?: boolean; listingId?: string; mint?: string }; })
    : await post<{ id?: string; tx?: string; done?: boolean; listingId?: string; mint?: string }>(`/api/nft/${kind}`, body);
  if (prep.done || !prep.id || !prep.tx) return { done: true, listingId: prep.listingId };
  const tx = Transaction.from(Buffer.from(prep.tx, "base64"));
  let signed: Transaction;
  try { signed = (await provider.signTransaction(tx)) as Transaction; }
  catch (e) {
    const m = String((e as { message?: string; code?: number })?.message ?? e);
    if ((e as { code?: number })?.code === 4001 || /reject|cancel|denied|declined/i.test(m)) throw new Error("Transaction cancelled");
    throw e;
  }
  if (!signed || typeof signed.serialize !== "function") throw new Error("The wallet did not return a signed transaction.");
  const raw = Buffer.from(signed.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64");
  let res = await post<NftTxResult>("/api/nft/tx", { id: prep.id, tx: raw });
  // Pas encore confirmée : on redemande quelques fois (le serveur regarde où en est la transaction)
  for (let i = 0; res.pending && i < 10; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    res = await post<NftTxResult>("/api/nft/tx", { id: prep.id, tx: raw }).catch(() => res);
  }
  return { ...res, mint: res.mint ?? prep.mint };
}
