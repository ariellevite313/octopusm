/**
 * Filtres du Terminal du wallet connecté (retrouvés sur tous les appareils, lus par Janus).
 *   GET : { filters, presets }
 *   PUT { filters?, presets? } : enregistre (presets : 20 au plus, { name, filters })
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { createAdminClient } from "@/lib/supabase/server";
import { cleanFilters } from "@/lib/terminal-filters";

export const dynamic = "force-dynamic";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any;

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { data } = await db().from("terminal_filters").select("filters, presets").eq("wallet", s.wallet).maybeSingle();
  return NextResponse.json({ filters: data?.filters ?? null, presets: data?.presets ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  { const lim = await limited(req, "term-filters", 60); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { filters?: unknown; presets?: unknown };
  const row: Record<string, unknown> = { wallet: s.wallet, updated_at: new Date().toISOString() };
  if (b.filters !== undefined) row.filters = cleanFilters(b.filters);
  if (b.presets !== undefined) {
    if (!Array.isArray(b.presets)) return NextResponse.json({ error: "Invalid presets" }, { status: 400 });
    row.presets = b.presets.slice(0, 20).map((p: { name?: unknown; filters?: unknown }) => ({ name: String(p?.name ?? "Filter").slice(0, 40), filters: cleanFilters(p?.filters) }));
  }
  const { error } = await db().from("terminal_filters").upsert(row, { onConflict: "wallet" });
  if (error) return NextResponse.json({ error: "Could not save your filters right now" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
