import "server-only";
import { PrivyClient } from "@privy-io/server-auth";

/** Wallets créés par Privy pour ce jeton (compte X, GitHub ou Twitch) : Solana (compte OM) et EVM (compte Aido). null si le jeton est refusé. */
export async function privyWallets(token: unknown): Promise<{ sol: string | null; evm: string | null } | null> {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID, secret = process.env.PRIVY_APP_SECRET;
  if (!appId || !secret || typeof token !== "string" || token.length < 20 || token.length > 4000) return null;
  try {
    const privy = new PrivyClient(appId, secret);
    const user = await privy.getUser((await privy.verifyAuthToken(token)).userId);
    const of = (chain: string) => {
      const w = user.linkedAccounts.find((a) => a.type === "wallet" && (a as { walletClientType?: string }).walletClientType === "privy" && (a as { chainType?: string }).chainType === chain) as { address?: string } | undefined;
      return w?.address ?? null;
    };
    return { sol: of("solana"), evm: of("ethereum") };
  } catch (e) { console.warn("[privy-wallets]", e instanceof Error ? e.message : e); return null; }
}
