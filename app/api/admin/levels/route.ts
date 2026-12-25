/**
 * Admin : niveaux de gains. GET : demandes de prime et suivi de chaque personne.
 * POST { id, action: approve | reject | paid, reason?, paid_tx? } ; POST { action: "refresh" } recalcule les gains par paquets.
 */
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { createAdminClient } from "@/lib/supabase/server";
import { allRows } from "@/lib/supabase/all-rows";
import { EARNING_LEVELS } from "@/lib/earning-levels";
import { earnedOf, refreshLevels } from "@/lib/earning-levels-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  type Cache = { wallet: string; level: number; base: number; earned_usd: number; tokens_usd: number; markets_usd: number; referral_usd: number; updated_at: string };
  type Claim = { wallet: string; status: string; amount_usd: number };
  try {
    const [claims, cache, asked] = await Promise.all([
      allRows<Claim>(() => db.from("level_claims").select("*").order("created_at", { ascending: false }).order("id")),
      allRows<Cache>(() => db.from("level_cache").select("*").gt("earned_usd", 0).order("wallet")),
      allRows<{ wallet: string; level: number }>(() => db.from("level_rewards").select("wallet, level").order("wallet").order("level")),
    ]);
    const done = new Set(asked.map((r) => `${r.wallet}:${r.level}`));
    // Noms et photos (les adresses 0x peuvent être enregistrées avec des majuscules)
    const who = new Map<string, { name: string | null; username: string | null; avatar: string | null }>();
    const ids = [...new Set([...cache, ...claims].map((r) => r.wallet))];
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100), sol = part.filter((w) => !w.startsWith("0x")), evm = part.filter((w) => /^0x[0-9a-f]{40}$/.test(w));
      const q = await Promise.all([
        sol.length ? db.from("wallets").select("address, display_name, username, avatar_src").in("address", sol) : { data: [] },
        evm.length ? db.from("wallets").select("address, display_name, username, avatar_src").or(evm.map((w) => `address.ilike.${w}`).join(",")) : { data: [] },
      ]);
      for (const w of q.flatMap((x) => x.data ?? []) as { address: string; display_name: string | null; username: string | null; avatar_src: string | null }[])
        who.set(w.address.startsWith("0x") ? w.address.toLowerCase() : w.address, { name: w.display_name, username: w.username, avatar: w.avatar_src });
    }
    const people = cache.map((c) => ({
      ...c, ...(who.get(c.wallet) ?? { name: null, username: null, avatar: null }),
      due: EARNING_LEVELS.map((_, i) => i).filter((i) => i <= c.level && i > c.base && !done.has(`${c.wallet}:${i}`)),
      paid_usd: claims.filter((x) => x.wallet === c.wallet && x.status === "paid").reduce((a, x) => a + Number(x.amount_usd), 0),
    })).sort((a, b) => Number(b.earned_usd) - Number(a.earned_usd));
    return NextResponse.json({ claims: claims.map((c) => ({ ...c, ...(who.get(c.wallet) ?? {}) })), people }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }
}

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; action?: unknown; reason?: unknown; paid_tx?: unknown };
  if (b.action === "refresh") {
    try { return NextResponse.json({ left: await refreshLevels(createAdminClient()) }); }
    catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 503 }); }
  }
  if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/i.test(b.id)) return NextResponse.json({ error: "id required" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const now = new Date().toISOString(), by = await getWalletAddress();
  const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  let from: string[], set: Record<string, unknown>;
  if (b.action === "approve") {
    // Dernier contrôle avant l'accord : les gains sont relus, ils doivent toujours couvrir les niveaux demandés
    const { data: c } = await db.from("level_claims").select("wallet, levels").eq("id", b.id).maybeSingle();
    if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const e = await earnedOf(db, c.wallet).catch(() => null);
    if (!e) return NextResponse.json({ error: "Could not check the earnings, try again" }, { status: 503 });
    if (e.level < Math.max(...(c.levels as number[]))) return NextResponse.json({ error: "Earnings no longer reach this level" }, { status: 409 });
    from = ["review"]; set = { status: "ready", reviewed_by: by, reviewed_at: now };
  } else if (b.action === "reject") { from = ["review", "ready"]; set = { status: "rejected", reason: text(b.reason, 300), reviewed_by: by, reviewed_at: now }; }
  else if (b.action === "paid") {
    const tx = text(b.paid_tx, 120);
    if (!tx) return NextResponse.json({ error: "Transaction required" }, { status: 400 });
    from = ["ready"]; set = { status: "paid", paid_tx: tx, paid_at: now, reviewed_by: by };
  } else return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const { data, error } = await db.from("level_claims").update(set).eq("id", b.id).in("status", from).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Already processed" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
