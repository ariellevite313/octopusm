import "server-only";
/**
 * Preuve qu'une transaction a bien été voulue par ce wallet pour cette action : la note (memo) signée par le wallet
 * doit contenir les champs attendus. Sert aux routes v1 qui agissent au nom d'un wallet donné par une app partenaire.
 */
import { solanaConnection } from "@/lib/solana/rpc";

const MEMO_PROGRAMS = new Set(["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"]);

/** "ok" si la note signée par `wallet` contient tous les `fields` ; "pending" si la transaction n'est pas encore visible. */
export async function memoProof(signature: string, wallet: string, fields: string[]): Promise<"ok" | "pending" | "bad"> {
  const tx = await solanaConnection().getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
  if (!tx) return "pending";
  if (tx.meta?.err) return "bad";
  const signers = tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey.toBase58());
  if (!signers.includes(wallet)) return "bad";
  for (const ix of tx.transaction.message.instructions) {
    const pid = ix.programId.toBase58();
    if (!MEMO_PROGRAMS.has(pid)) continue;
    const text = "parsed" in ix && typeof ix.parsed === "string" ? ix.parsed : "";
    const parts = new Set(text.split("&"));
    if (fields.every((f) => parts.has(f))) return "ok";
  }
  return "bad";
}
