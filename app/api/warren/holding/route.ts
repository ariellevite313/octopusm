/** GET /api/warren/holding?wallet=&token=aura (solde et prix du $AURA) ou sans token : $WARREN détenus (quantité, valeur en $), logo et pourboires reçus / envoyés. */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { WARREN_MINT } from "@/lib/warren";
import { AURA_MINT } from "@/lib/aura";
import { cashbackOf } from "@/lib/warren-cashback";
import { limited } from "@/lib/limit";
import { requireSessionWallet } from "@/lib/social/session";

const held = (accs: { account: { data: unknown } }[]) =>
  accs.reduce((n, a) => n + Number((a.account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } }).parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);

export async function GET(req: Request) {
  { const lim = await limited(req, "warren-holding", 40, 60_000); if (lim) return lim; }
  const w = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)) return NextResponse.json({ amount: 0, usd: 0, logo: null, price: null, received: 0, sent: 0 });
  if (new URL(req.url).searchParams.get("token") === "aura") {
    if (!AURA_MINT) return NextResponse.json({ amount: 0, usd: 0, price: null, received: 0, sent: 0 });
    const [accs, jup] = await Promise.all([
      solanaConnection().getParsedTokenAccountsByOwner(new PublicKey(w), { mint: new PublicKey(AURA_MINT) }).catch(() => null),
      jupTokens([AURA_MINT]),
    ]);
    // Solde illisible : null, jamais « 0 »
    const amount = accs ? held(accs.value) : null, price = jup.get(AURA_MINT)?.usdPrice ?? null;
    return NextResponse.json({ amount, usd: price && amount != null ? amount * price : null, price, received: 0, sent: 0, known: accs != null }, { headers: { "Cache-Control": "no-store" } });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  // Le cashback en attente n'est montré qu'à la personne elle-même
  const ses = await requireSessionWallet().catch(() => null);
  const me = ses && "wallet" in ses ? ses.wallet : null;
  const [accs, jup, rec, snt, cb] = await Promise.all([
    solanaConnection().getParsedTokenAccountsByOwner(new PublicKey(w), { mint: new PublicKey(WARREN_MINT) }).catch(() => null),
    jupTokens([WARREN_MINT]),
    db.from("warren_tips").select("amount").eq("recipient", w).limit(5000).then((r: { data: { amount: number }[] | null }) => r.data ?? [], () => []),
    db.from("warren_tips").select("amount").eq("sender", w).limit(5000).then((r: { data: { amount: number }[] | null }) => r.data ?? [], () => []),
    cashbackOf(db, w).then((c) => (me === w ? c : { pendingUsd: 0, pendingVolume: 0, paidWarren: c.paidWarren })).catch(() => ({ pendingUsd: 0, pendingVolume: 0, paidWarren: 0 })),
  ]);
  const amount = held(accs?.value ?? []);
  const t = jup.get(WARREN_MINT);
  const price = t?.usdPrice ?? null;
  const sum = (l: { amount: number }[]) => l.reduce((n, x) => n + Number(x.amount || 0), 0);
  return NextResponse.json({ amount, usd: price ? amount * price : null, price, logo: t?.icon ?? null, received: sum(rec), sent: sum(snt), cashback: cb, known: accs != null }, { headers: { "Cache-Control": "no-store" } });
}
