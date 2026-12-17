/**
 * Adresse RPC Solana à utiliser DANS LE NAVIGATEUR : le relais du site (/api/solana/rpc).
 * Les RPC publics refusent les appels directs du navigateur (403), ce qui bloquait l'envoi et le trading.
 * Côté serveur, on garde l'adresse configurée.
 */
export function browserRpc(): string {
  if (typeof window !== "undefined") return `${window.location.origin}/api/solana/rpc`;
  return process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
}
