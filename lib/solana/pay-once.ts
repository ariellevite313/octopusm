/**
 * Paiement signé UNE seule fois. Avant, une erreur après la signature relançait toute la boucle : la personne pouvait
 * signer et payer deux ou trois fois la même mise. Ici, seul l'envoi des mêmes octets est retenté (sans effet si déjà parti).
 */
import type { Connection, Transaction } from "@solana/web3.js";
import bs58 from "bs58";

type Provider = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signTransaction?: (tx: any) => Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signAndSendTransaction?: (tx: any, opts?: any) => Promise<{ signature: string }>;
};

/** Première signature d'une transaction sérialisée : c'est son identifiant, connu avant même l'envoi. */
export const signatureOf = (raw: Uint8Array): string => bs58.encode(raw.slice(1, 65));

export async function payOnce(provider: Provider, conn: Pick<Connection, "sendRawTransaction" | "getSignatureStatuses">, tx: Transaction, onSigned?: () => void, wait = 1500): Promise<string> {
  if (!provider.signTransaction) {
    if (!provider.signAndSendTransaction) throw new Error("Wallet does not support signing transactions.");
    const { signature } = await provider.signAndSendTransaction(tx, { maxRetries: 3, preflightCommitment: "confirmed" });
    onSigned?.();
    return signature;
  }
  const raw = ((await provider.signTransaction(tx)) as { serialize(): Uint8Array }).serialize();
  onSigned?.();
  const sig = signatureOf(raw);
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, wait));
    try { return await conn.sendRawTransaction(raw, { maxRetries: 5, preflightCommitment: "confirmed" }); }
    catch (e) {
      last = e;
      // Déjà partie lors d'un essai précédent (réponse perdue) : le paiement compte
      if (/already been processed/i.test(e instanceof Error ? e.message : "")) return sig;
      const st = await conn.getSignatureStatuses([sig]).catch(() => null);
      if (st?.value[0] && !st.value[0].err) return sig;
    }
  }
  throw last;
}
