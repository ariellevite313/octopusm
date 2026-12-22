/** Heure réelle d'un paiement, lue sur la chaîne. Sert quand une mise arrive au serveur après la fermeture des mises. */
import { createPublicClient, http } from "viem";
import { arc } from "@/lib/arc-chain";
import { solanaConnection } from "@/lib/solana/rpc";

export async function paidAtMs(tx: string): Promise<number | null> {
  try {
    if (tx.startsWith("0x")) {
      const c = createPublicClient({ chain: arc, transport: http("https://rpc.mainnet.arc.io") });
      const rc = await c.getTransactionReceipt({ hash: tx as `0x${string}` });
      return Number((await c.getBlock({ blockNumber: rc.blockNumber })).timestamp) * 1000;
    }
    const t = await solanaConnection().getTransaction(tx, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    return t?.blockTime ? t.blockTime * 1000 : null;
  } catch { return null; }
}

/** La mise a-t-elle été payée avant l'heure limite ? null : impossible à lire pour l'instant, réessayer. */
export async function paidBefore(tx: string, closeMs: number, now = Date.now()): Promise<boolean | null> {
  if (now <= closeMs) return true;
  const at = await paidAtMs(tx);
  return at === null ? null : at <= closeMs;
}
