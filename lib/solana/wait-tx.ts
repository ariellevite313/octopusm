import type { Connection, VersionedTransactionResponse } from "@solana/web3.js";

/**
 * Attend qu'une transaction soit visible (environ 25 s au plus). L'attente se fait sur le serveur :
 * l'enregistrement se termine même si l'utilisateur ferme la page juste après son achat.
 */
export async function waitTx(conn: Connection, signature: string, tries = 10): Promise<VersionedTransactionResponse | null> {
  for (let i = 0; i < tries; i++) {
    const tx = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
    if (tx?.meta) return tx;
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 2500));
  }
  return null;
}
