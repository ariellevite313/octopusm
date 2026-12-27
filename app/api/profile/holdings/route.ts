/** GET /api/profile/holdings?wallet= : soldes $WARREN, $AURA et $CLT d'un wallet Solana, avec leur valeur. Lecture seule, données publiques. */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { CLT_MINT } from "@/lib/clt";
import { WARREN_MINT } from "@/lib/warren";
import { AURA_MINT } from "@/lib/aura";
import { limited } from "@/lib/limit";

const MINTS: [string, string | null][] = [["warren", WARREN_MINT], ["aura", AURA_MINT], ["clt", CLT_MINT]];
type Acc = { account: { data: unknown } };
const held = (l: Acc[]) => l.reduce((n, a) => n + Number((a.account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } }).parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);

export async function GET(req: Request) {
  { const lim = await limited(req, "profile-holdings", 40, 60_000); if (lim) return lim; }
  const w = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w)) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  const list = MINTS.filter((m): m is [string, string] => !!m[1]);
  const owner = new PublicKey(w);
  const [jup, ...accs] = await Promise.all([
    jupTokens(list.map(([, m]) => m)),
    ...list.map(([, m]) => solanaConnection().getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(m) }).then((r) => r.value as Acc[], () => null)),
  ]);
  const out: Record<string, { amount: number | null; usd: number | null }> = {};
  list.forEach(([k, m], i) => {
    // Solde illisible : null, jamais « 0 »
    const a = accs[i], amount = a ? held(a) : null, price = jup.get(m)?.usdPrice ?? null;
    out[k] = { amount, usd: amount != null && price ? amount * price : null };
  });
  return NextResponse.json(out, { headers: { "Cache-Control": "public, max-age=0, s-maxage=20" } });
}
