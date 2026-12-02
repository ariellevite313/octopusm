/**
 * Valeur en dollars d'un portefeuille (tous ses tokens), pour le profil public.
 * Même calcul que /api/bags (wallet connecté), mais pour n'importe quelle adresse : les soldes on-chain sont publics.
 */
import { arcBags, pinClt, solanaBags, splitBags } from "@/lib/bags";
import { getCltPriceUsd } from "@/services/profile-service";

export type WalletWorth = { total: number; change24h: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function walletWorth(wallet: string, admin: any): Promise<WalletWorth> {
  const isArc = wallet.startsWith("0x");
  const bags = isArc
    ? await arcBags(wallet, (await admin.from("arc_holdings")
        .select("balance_raw, launchpad_tokens (id, name, ticker, logo_url, mint_address, price_usd)")
        .eq("wallet", wallet.toLowerCase()).neq("balance_raw", "0")).data ?? [])
    : await solanaBags(wallet, async (mints) => {
        const out = [];
        for (let i = 0; i < mints.length; i += 200) {
          const { data } = await admin.from("launchpad_tokens").select("id, name, ticker, logo_url, price_usd, mint_address").in("mint_address", mints.slice(i, i + 200));
          out.push(...(data ?? []));
        }
        return out;
      });
  const split = splitBags(bags);
  const v = isArc ? split : pinClt(split, await getCltPriceUsd().catch(() => 0) || null);
  return { total: v.total, change24h: v.change24h };
}
