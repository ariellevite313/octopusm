import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { walletBalances } from "@/lib/withdraw-balance";
import { allRows } from "@/lib/supabase/all-rows";
import { getCltPriceUsd } from "@/services/profile-service";

const isClt  = (t: string) => t === "clawdtrust" || t === "clt";
const isUsdc = (t: string) => t === "usdc";

export async function GET() {
  try {
  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: { user } } = await (supabase as any).auth.getUser();
  const wallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!wallet) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  const admin = createAdminClient() as any;

  const [bal, octo] = await Promise.all([
    walletBalances(admin, wallet),
    // adminDb bypasses RLS, octo_transactions is written by service key (REF-D fix)
    allRows<{ amount: number }>(() => admin
      .from("octo_transactions")
      .select("id, amount")
      // Adresses 0x : sans tenir compte des majuscules (les tips sont enregistrés en minuscules). Pas de joker dans une adresse hex.
      [/^0x[0-9a-fA-F]{40}$/.test(wallet) ? "ilike" : "eq"]("wallet_address", wallet).order("id")),
  ]);
  const usdcBalance = bal.usdc.available, cltBalance = bal.clawdtrust.available;

  // ── OCTO ──────────────────────────────────────────────────────────────────
  const octoBalance = octo.reduce((sum, t) => sum + Number(t.amount ?? 0), 0);

  // ── Détail pour le portefeuille : gains, parrainage, valeur du CLT, variation sur 24 h ──
  const winningsUsdc = bal.usdc.predictions + bal.usdc.updown + bal.usdc.pools;
  const winningsClt  = bal.clawdtrust.predictions + bal.clawdtrust.updown + bal.clawdtrust.pools;
  const cltPriceUsd  = await getCltPriceUsd().catch(() => 0);
  let change24hUsd = 0;
  try {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const [c24, m24, u24] = await Promise.all([
      admin.from("referral_commissions").select("amount_usdc, amount_clt").eq("referrer_wallet", wallet).gte("created_at", since),
      admin.from("mutuel_bets").select("token, payout_amount").eq("wallet_address", wallet).not("payout_amount", "is", null).gte("paid_at", since),
      admin.from("updown_bets").select("token, payout").eq("wallet_address", wallet).in("status", ["won", "claimed", "paid"]).gte("paid_at", since),
    ]);
    const usd = (amt: number, tok: string) => (isClt(tok) ? amt * cltPriceUsd : isUsdc(tok) ? amt : 0);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const r of (c24.data ?? []) as any[]) change24hUsd += Number(r.amount_usdc ?? 0) + Number(r.amount_clt ?? 0) * cltPriceUsd;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const b of (m24.data ?? []) as any[]) change24hUsd += usd(Number(b.payout_amount ?? 0), b.token ?? "usdc");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const b of (u24.data ?? []) as any[]) change24hUsd += usd(Number(b.payout ?? 0), b.token ?? "usdc");
  } catch { change24hUsd = 0; }

  return NextResponse.json({
    usdcBalance, cltBalance, octoBalance,
    winningsUsdc, winningsClt, referralUsdc: bal.usdc.referrals, referralClt: bal.clawdtrust.referrals,
    cltPriceUsd, change24hUsd: Math.round(change24hUsd * 100) / 100,
  });
  } catch (err) {
    console.error("[balance] unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
