/**
 * POST /api/admin/remove { kind: "hackathon" | "squad" | "store", id, restore? } : un admin retire (ou remet) un élément public.
 * - hackathon : le projet passe en « excluded » (hors liste, classement et votes)
 * - squad     : la squad est masquée
 * - store     : l'app de l'OM Store est masquée
 * - wallet    : le wallet est retiré de tous les classements (id = adresse du wallet)
 * GET : les wallets retirés des classements (pour les remettre).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { getProfiles } from "@/lib/profiles";
import { clearHiddenCache } from "@/lib/leaderboard-hidden";
import { resolveProfileParam } from "@/lib/handles";

const WALLET = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;

export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data } = await db.from("leaderboard_hidden").select("wallet, reason, created_at").order("created_at", { ascending: false }).limit(500).then((r: unknown) => r, () => ({ data: [] }));
  const rows = (data ?? []) as { wallet: string; reason: string | null; created_at: string }[];
  const prof = await getProfiles(db, rows.map((r) => r.wallet)).catch(() => new Map());
  return NextResponse.json({ hidden: rows.map((r) => ({ ...r, name: prof.get(r.wallet)?.name ?? null, avatar: prof.get(r.wallet)?.avatar_src ?? null })) });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { kind?: string; id?: string; restore?: boolean };
  const id = String(b.id ?? "").trim();
  const back = !!b.restore;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  if (b.kind === "wallet") {
    // Adresse ou @identifiant
    const w = WALLET.test(id) ? (id.startsWith("0x") ? id.toLowerCase() : id) : await resolveProfileParam(id).catch(() => null);
    if (!w) return NextResponse.json({ error: "No account found with this address or @username" }, { status: 400 });
    const r = back ? await db.from("leaderboard_hidden").delete().eq("wallet", w)
      : await db.from("leaderboard_hidden").upsert({ wallet: w, reason: (b as { reason?: string }).reason?.slice(0, 200) ?? null, hidden_by: await getWalletAddress().catch(() => null) }, { onConflict: "wallet" });
    if (r.error) { console.error("[admin-remove] wallet", r.error.message); return NextResponse.json({ error: "Failed" }, { status: 500 }); }
    clearHiddenCache();
    return NextResponse.json({ ok: true });
  }
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  let res: { error: { message: string } | null };
  if (b.kind === "hackathon") res = await db.from("hackathon_projects").update({ status: back ? "approved" : "excluded" }).eq("id", id);
  else if (b.kind === "squad") res = await db.from("squads").update({ hidden: !back }).eq("id", id);
  else if (b.kind === "store") {
    res = await db.from("discover_apps").update({ status: back ? "live" : "hidden" }).eq("id", id);
    if (!res.error && !back) await db.from("discover_reports").update({ status: "done" }).eq("app_id", id).eq("status", "open");
  } else return NextResponse.json({ error: "Invalid kind" }, { status: 400 });
  if (res.error) { console.error("[admin-remove]", b.kind, res.error.message); return NextResponse.json({ error: "Failed" }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
