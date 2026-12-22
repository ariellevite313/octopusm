/**
 * Adresses données avant paiement (ancien fonctionnement) : après 24 h sans frais payés, l'adresse est retirée du
 * lancement et sa clé retourne dans la réserve (DoGE, PEPE, CLT). Le lancement reste en attente : la personne peut
 * toujours payer et recevoir une nouvelle adresse. Une adresse qui existe déjà sur la chaîne n'est jamais touchée.
 */
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";

const DAY = 24 * 3600_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function releaseUnpaid(db: any, limit = 100): Promise<number> {
  const { data, error } = await db.from("launchpad_tokens").select("id, mint_address, fee_paid_at")
    .eq("status", "pending").eq("chain", "solana").is("fee_paid_at", null).not("vanity_secret_key", "is", null).not("mint_address", "is", null)
    .lte("created_at", new Date(Date.now() - DAY).toISOString()).order("created_at", { ascending: true }).limit(Math.min(limit, 100));
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { id: string; mint_address: string }[];
  if (!rows.length) return 0;
  // Lecture en échec : on ne libère rien (l'erreur remonte)
  const onChain = await solanaConnection().getMultipleAccountsInfo(rows.map((r) => new PublicKey(r.mint_address)), "confirmed");
  let freed = 0;
  for (let i = 0; i < rows.length; i++) {
    if (onChain[i] !== null) continue;
    const { data: done } = await db.from("launchpad_tokens")
      .update({ mint_address: null, vanity_secret_key: null, tx_base64: null, tx_prepared_at: null, dbc_config_address: null, dbc_config_secret: null })
      .eq("id", rows[i].id).eq("status", "pending").is("fee_paid_at", null).eq("mint_address", rows[i].mint_address).select("id");
    if (!done?.length) continue; // payé ou relancé entre-temps
    const { error: relErr } = await db.rpc("release_vanity_keypair_by_token", { p_token_id: rows[i].id });
    if (relErr) console.error("[release-unpaid]", rows[i].id, relErr.message);
    freed++;
  }
  return freed;
}

let last = 0;
/** En arrière-plan, une fois par heure au plus : marche même si le cron n'est pas planifié. */
export function releaseUnpaidSoon(db: unknown): void {
  if (Date.now() - last < 3600_000) return;
  last = Date.now();
  void releaseUnpaid(db).then((n) => { if (n) console.log(`[release-unpaid] ${n} addresses released`); }).catch((e) => console.error("[release-unpaid]", e));
}
