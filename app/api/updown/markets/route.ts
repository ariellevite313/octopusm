import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * GET /api/updown/markets?symbol=BTCUSDT
 * Returns active (open) markets for a given symbol, plus the latest resolved ones.
 */
export async function GET(req: Request) {
  try {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get("symbol")?.toUpperCase();

  if (!symbol || !["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "PEPEUSDT", "DOGEUSDT"].includes(symbol)) {
    return NextResponse.json({ error: "Invalid symbol" }, { status: 400 });
  }

  const admin = createAdminClient() as any;

  // Get open markets dont resolve_at est dans le futur
  // Trié par opens_at ascending pour prendre le plus proche (slot courant)
  const now = new Date().toISOString();
  const { data: openData } = await admin
    .from("updown_markets")
    .select("*")
    .eq("symbol", symbol)
    .eq("status", "open")
    .gt("resolve_at", now)
    .order("opens_at", { ascending: true });

  // Get last resolved per duration (descending = most recent first)
  const { data: resolvedData, error } = await admin
    .from("updown_markets")
    .select("*")
    .eq("symbol", symbol)
    .eq("status", "resolved")
    .order("closes_at", { ascending: false })
    .limit(10);

  if (error) {
    return serverError("updown/markets", error);
  }

  // Group: earliest open (current slot) + latest resolved per duration
  const byDuration: Record<number, { open?: any; resolved?: any }> = {};
  for (const m of (openData ?? [])) {
    const d = m.duration_min as number;
    if (!byDuration[d]) byDuration[d] = {};
    if (!byDuration[d].open) byDuration[d].open = m;
  }
  for (const m of (resolvedData ?? [])) {
    const d = m.duration_min as number;
    if (!byDuration[d]) byDuration[d] = {};
    if (!byDuration[d].resolved) byDuration[d].resolved = m;
  }

  return NextResponse.json({ ok: true, markets: byDuration }, {
    headers: { "Cache-Control": "no-store" },
  });
  } catch (err) {
    console.error("[markets] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
