"use client";
/** Navigateur : demande la transaction au serveur, la fait signer par le portefeuille, puis la fait enregistrer. */
import { browserRpc } from "@/lib/solana/browser-rpc";
import { tradedMint } from "@/lib/swap/mints";
import { VersionedTransaction } from "@solana/web3.js";
import { getProviderByType, type WalletType } from "@/lib/wallet/adapters";
import { currentPath, feePayerOf, signWithoutProvider } from "@/lib/wallet/sign-fallback";
import { mevOn } from "./amounts";
export * from "./amounts";

export type SwapReq = { inputMint: string; outputMint: string; amount: string; slippageBps: number; ref?: string; priority?: "auto" | "fast" | "turbo"; mev?: boolean };

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error ?? "Swap failed");
  return j;
}

/** Signe et envoie ; renvoie la signature. Le serveur ne voit jamais la clé. */
export async function executeSwap(req: SwapReq, walletType: WalletType): Promise<string> {
  const provider = getProviderByType(walletType);
  // Anti-MEV : seulement si le wallet sait signer sans envoyer (on envoie nous-mêmes au block engine de Jito)
  const mev = (req.mev ?? mevOn()) && !!provider?.signTransaction;
  const { tx } = await post<{ tx: string }>("/api/swap/tx", { ...req, mev });
  const raw = Buffer.from(tx, "base64");
  // Pas de wallet injecté (mobile) : signature par lien profond ou ouverture dans le wallet
  if (!provider) {
    return signWithoutProvider(walletType, feePayerOf(raw), raw, {
      returnTo: currentPath(),
      records: [{ url: "/api/swap/record", sigField: "signature", body: { inputMint: req.inputMint, outputMint: req.outputMint, ref: req.ref } }],
    });
  }
  const vtx = VersionedTransaction.deserialize(raw);
  let signature: string;
  if (mev && provider.signTransaction) {
    const signed = await provider.signTransaction(vtx);
    signature = (await post<{ signature: string }>("/api/swap/send", { tx: Buffer.from((signed as { serialize(): Uint8Array }).serialize()).toString("base64") })).signature;
  } else if (provider.signAndSendTransaction) {
    signature = (await provider.signAndSendTransaction(vtx, { skipPreflight: false, maxRetries: 3 })).signature;
  } else if (provider.signTransaction) {
    const signed = await provider.signTransaction(vtx);
    const { Connection } = await import("@solana/web3.js");
    const conn = new Connection(browserRpc(), "confirmed");
    signature = await conn.sendRawTransaction((signed as { serialize(): Uint8Array }).serialize(), { skipPreflight: false, maxRetries: 3 });
  } else throw new Error("Wallet does not support signing");

  // Enregistrement (frais, volume) : le serveur relit la transaction une fois confirmée
  void (async () => {
    for (let i = 0; i < 6; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 2500 + i * 1500)); // le premier appel attend la transaction côté serveur
      const r = await fetch("/api/swap/record", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signature, inputMint: req.inputMint, outputMint: req.outputMint, ref: req.ref }) }).catch(() => null);
      if (r && r.status !== 404) {
        if (r.ok) window.dispatchEvent(new CustomEvent("om-trade-recorded", { detail: { mint: tradedMint(req.inputMint, req.outputMint) } }));
        break;
      }
    }
  })();
  return signature;
}
