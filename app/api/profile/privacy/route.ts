/** GET / POST /api/profile/privacy { chartTrades: boolean } : montrer ou non mes trades sur les graphiques. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data, error } = await db.from("wallets").select("hide_chart_trades").eq("address", s.wallet).maybeSingle();
  return NextResponse.json({ chartTrades: error ? true : !data?.hide_chart_trades });
}

export async function POST(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { chartTrades?: unknown };
  if (typeof b.chartTrades !== "boolean") return NextResponse.json({ error: "Invalid value" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { error } = await db.from("wallets").update({ hide_chart_trades: !b.chartTrades }).eq("address", s.wallet);
  if (error) return NextResponse.json({ error: "Could not save" }, { status: 500 });
  return NextResponse.json({ ok: true, chartTrades: b.chartTrades });
}
