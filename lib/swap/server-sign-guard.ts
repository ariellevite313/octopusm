/**
 * Serveur : garde-fou avant qu'un wallet chaud d'OM (cashback, plateforme) signe un swap construit par l'API Jupiter.
 * La transaction vient d'un service externe : si sa réponse était piégée, elle pourrait vider le wallet.
 * On la simule et on refuse si :
 *  - le payeur n'est pas notre wallet ;
 *  - le wallet perd plus de SOL que prévu (montant du swap + marge pour les frais et comptes) ;
 *  - un compte de token surveillé baisse, change de propriétaire, reçoit un délégué ou une autorité de fermeture.
 */
import { PublicKey, type Connection, type VersionedTransaction } from "@solana/web3.js";

export class UnsafeSwapError extends Error {}

export async function assertSafeServerSwap(conn: Connection, vtx: VersionedTransaction, payer: PublicKey, maxLamports: bigint, watchTokenAccounts: PublicKey[] = []): Promise<void> {
  const keys = vtx.message.staticAccountKeys;
  if (!keys[0]?.equals(payer)) throw new UnsafeSwapError("Swap fee payer is not our wallet");
  const watched = [payer, ...watchTokenAccounts];
  const pre = await conn.getMultipleAccountsInfo(watched, "confirmed");
  const sim = await conn.simulateTransaction(vtx, {
    sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed",
    accounts: { encoding: "base64", addresses: watched.map((k) => k.toBase58()) },
  });
  if (sim.value.err) throw new UnsafeSwapError("Swap simulation failed (check the wallet balance)");
  const post = sim.value.accounts ?? [];
  // SOL : jamais plus que le montant prévu + 0,02 SOL (frais réseau, ouverture de comptes)
  const before = BigInt(pre[0]?.lamports ?? 0), after = BigInt(post[0]?.lamports ?? 0);
  if (before - after > maxLamports + 20_000_000n) throw new UnsafeSwapError("Swap would spend more SOL than expected");
  // Comptes de token : même propriétaire, pas de délégué, pas d'autorité de fermeture ajoutée
  for (let i = 1; i < watched.length; i++) {
    const p = post[i];
    if (!pre[i] || !p) continue; // compte pas encore créé
    const data = Buffer.from((p.data as unknown as [string, string])[0], "base64");
    if (data.length < 165) continue;
    const owner = new PublicKey(data.subarray(32, 64));
    const hasDelegate = data.readUInt32LE(72) !== 0;
    const hasClose = data.readUInt32LE(129) !== 0;
    const preData = pre[i]!.data;
    const preClose = preData.length >= 165 && preData.readUInt32LE(129) !== 0;
    if (!owner.equals(payer) || hasDelegate || (hasClose && !preClose)) throw new UnsafeSwapError("Swap would change a token account authority");
    if (preData.length >= 72 && data.readBigUInt64LE(64) < preData.readBigUInt64LE(64)) throw new UnsafeSwapError("Swap would take tokens from our wallet");
  }
}
