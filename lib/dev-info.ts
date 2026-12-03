/**
 * Infos sur le dev (créateur) d'un token Solana, uniquement depuis la blockchain (gratuit) :
 *  - créateur : lu dans la courbe pump.fun du token (champ « creator »), sinon celui qui a payé la toute première
 *    transaction du token ;
 *  - tokens qu'il a lancés : ceux qu'OM a déjà vus de lui (le chiffre grandit avec le suivi), et combien ont migré
 *    (courbe pump.fun terminée) ;
 *  - part du token qu'il détient encore.
 * Le créateur est gardé en base (token_devs) ; ses lancements sont recomptés une fois par heure au plus.
 */
import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { solanaConnection } from "@/lib/solana/rpc";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;
const PUMP = new PublicKey("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");
const HOUR = 3600_000;

export type DevInfo = { dev: string; hold: number | null; launched: number | null; migrated: number | null };

const curveOf = (mint: string) => PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"), new PublicKey(mint).toBuffer()], PUMP)[0];
/** Courbe pump.fun : 8 octets d'en-tête, 5 nombres u64, « complete » (migré), puis le créateur (32 octets). */
function readCurve(data: Buffer | null | undefined): { complete: boolean; creator: string | null } | null {
  if (!data || data.length < 49) return null;
  const complete = data[48] === 1;
  const creator = data.length >= 81 ? new PublicKey(data.subarray(49, 81)).toBase58() : null;
  return { complete, creator: creator && creator !== PublicKey.default.toBase58() ? creator : null };
}

/** Créateur d'après la blockchain : celui qui a payé la première transaction du token (3 000 transactions au plus en arrière). */
async function firstPayer(mint: string): Promise<string | null> {
  const conn = solanaConnection();
  let before: string | undefined;
  for (let page = 0; page < 3; page++) {
    const sigs = await conn.getSignaturesForAddress(new PublicKey(mint), { limit: 1000, before }).catch(() => null);
    if (!sigs?.length) return null;
    if (sigs.length < 1000) {
      const tx = await conn.getTransaction(sigs[sigs.length - 1].signature, { maxSupportedTransactionVersion: 0 }).catch(() => null);
      return tx?.transaction.message.staticAccountKeys[0]?.toBase58() ?? null;
    }
    before = sigs[sigs.length - 1].signature;
  }
  return null; // token trop actif pour remonter à sa création
}

/** Part du token (en %) que le dev détient encore. */
async function devHold(mint: string, dev: string): Promise<number | null> {
  try {
    const conn = solanaConnection();
    const key = new PublicKey(mint);
    const [accs, supply] = await Promise.all([conn.getParsedTokenAccountsByOwner(new PublicKey(dev), { mint: key }), conn.getTokenSupply(key)]);
    const total = Number(supply.value.amount);
    if (!(total > 0)) return null;
    const held = accs.value.reduce((s, a) => s + Number((a.account.data.parsed as { info?: { tokenAmount?: { amount?: string } } }).info?.tokenAmount?.amount ?? 0), 0);
    return Math.round((held / total) * 10000) / 100;
  } catch { return null; }
}

/** Tokens de ce dev vus par OM (100 au plus) et combien ont terminé leur courbe pump.fun. */
async function launches(dev: string): Promise<{ launched: number; migrated: number }> {
  const { data } = await db().from("token_devs").select("mint").eq("dev", dev).limit(100).then((r: unknown) => r, () => ({ data: [] }));
  const mints = ((data ?? []) as { mint: string }[]).map((r) => r.mint);
  if (!mints.length) return { launched: 0, migrated: 0 };
  const infos = await solanaConnection().getMultipleAccountsInfo(mints.map(curveOf)).catch(() => [] as null[]);
  return { launched: mints.length, migrated: infos.filter((a) => readCurve(a?.data)?.complete).length };
}

/** Infos sur le dev d'un token (null si le créateur est introuvable). */
export async function devInfo(mint: string): Promise<DevInfo | null> {
  const d = db();
  const { data: cached } = await d.from("token_devs").select("dev, launched, migrated, checked_at").eq("mint", mint).maybeSingle().then((r: unknown) => r, () => ({ data: null }));
  let dev: string | null = cached?.dev ?? null;
  let launched: number | null = cached?.launched ?? null, migrated: number | null = cached?.migrated ?? null;
  if (!cached || Date.now() - Date.parse(cached.checked_at) > HOUR) {
    if (!dev) {
      const curve = readCurve((await solanaConnection().getAccountInfo(curveOf(mint)).catch(() => null))?.data);
      dev = curve?.creator ?? (await firstPayer(mint));
    }
    // Enregistré d'abord, pour que ce token compte dans les lancements du dev
    await d.from("token_devs").upsert({ mint, dev, launched, migrated, checked_at: new Date().toISOString() }, { onConflict: "mint" }).then(() => {}, () => {});
    if (dev) {
      ({ launched, migrated } = await launches(dev));
      await d.from("token_devs").update({ launched, migrated }).eq("mint", mint).then(() => {}, () => {});
    }
  }
  if (!dev) return null;
  return { dev, hold: await devHold(mint, dev), launched, migrated };
}
