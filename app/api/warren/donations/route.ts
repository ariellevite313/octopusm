/** GET /api/warren/donations : dons en $WARREN pour soutenir omdot.fun (total, nombre, derniers donateurs, meilleurs soutiens). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getProfiles } from "@/lib/profiles";
import { avatarOr } from "@/lib/default-avatar";
import { TREASURY_ADDRESS } from "@/lib/market/betting";
import { limited } from "@/lib/limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  { const lim = await limited(req, "warren-donations", 30, 60_000); if (lim) return lim; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data } = await db.from("warren_tips").select("sender, amount, created_at").eq("recipient", TREASURY_ADDRESS).order("created_at", { ascending: false }).limit(2000);
  const rows = (data ?? []) as { sender: string; amount: number; created_at: string }[];
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.sender, (by.get(r.sender) ?? 0) + Number(r.amount));
  const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const recent = rows.slice(0, 15);
  const profiles = await getProfiles(db, [...new Set([...top.map((t) => t[0]), ...recent.map((r) => r.sender)])]).catch(() => new Map());
  const who = (w: string) => { const p = profiles.get(w); return { wallet: w, name: p?.name ?? `${w.slice(0, 4)}…${w.slice(-4)}`, avatar: avatarOr(p?.avatar_src ?? null) }; };
  return NextResponse.json({
    to: TREASURY_ADDRESS,
    total: rows.reduce((n, r) => n + Number(r.amount), 0),
    donors: by.size,
    top: top.map(([w, amount]) => ({ ...who(w), amount })),
    recent: recent.map((r) => ({ ...who(r.sender), amount: Number(r.amount), at: r.created_at })),
  }, { headers: { "Cache-Control": "no-store" } });
}
