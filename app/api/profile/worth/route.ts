/**
 * GET /api/profile/worth?wallet=…&range=1D|1W|1M|ALL : combien un profil a dans son portefeuille, en dollars,
 * la variation sur 24 h et l'historique pour le graphique. Public (les soldes on-chain le sont), limité.
 * La valeur est relevée au plus une fois par heure : le graphique se remplit au fil des visites.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { limited } from "@/lib/limit";
import { walletWorth, type WalletWorth } from "@/lib/wallet-worth";

export const dynamic = "force-dynamic";
const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const RANGE_MS: Record<string, number> = { "1D": 864e5, "1W": 7 * 864e5, "1M": 30 * 864e5 };
const cache = new Map<string, { at: number; v: WalletWorth }>();

export async function GET(req: Request) {
  { const lim = await limited(req, "profile-worth", 60, 60_000); if (lim) return lim; }
  const sp = new URL(req.url).searchParams;
  const wallet = (sp.get("wallet") ?? "").trim();
  const range = (sp.get("range") ?? "1D").toUpperCase();
  if (!SOL.test(wallet) && !EVM.test(wallet)) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  const key = wallet.startsWith("0x") ? wallet.toLowerCase() : wallet;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  let v: WalletWorth;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) v = hit.v;
  else {
    try { v = await walletWorth(wallet, db); } catch { return NextResponse.json({ error: "Could not read the wallet right now" }, { status: 502 }); }
    cache.set(key, { at: Date.now(), v });
    if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
  }

  // Historique : un relevé par heure au plus, puis la série de la période demandée
  let series: { t: string; usd: number }[] = [];
  try {
    const { data: last } = await db.from("wallet_worth_snapshots").select("at").eq("wallet", key).order("at", { ascending: false }).limit(1).maybeSingle();
    if (!last || Date.now() - Date.parse(last.at) > 3600_000) await db.from("wallet_worth_snapshots").insert({ wallet: key, usd: v.total });
    let q = db.from("wallet_worth_snapshots").select("at, usd").eq("wallet", key).order("at", { ascending: true }).limit(2000);
    if (RANGE_MS[range]) q = q.gte("at", new Date(Date.now() - RANGE_MS[range]).toISOString());
    const { data } = await q;
    series = ((data ?? []) as { at: string; usd: number }[]).map((r) => ({ t: r.at, usd: Number(r.usd) || 0 }));
  } catch { /* table pas encore créée : pas de graphique */ }

  return NextResponse.json({ ...v, series });
}
