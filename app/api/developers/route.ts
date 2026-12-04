/**
 * Portail développeurs (wallet connecté).
 *   GET  : mes apps (clé masquée) et leurs chiffres (swaps, lancements)
 *   POST { name, website?, payout_wallet } : crée une app et sa clé API (montrée une seule fois). 5 apps au plus.
 */
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { requireWallet } from "@/lib/social/session";
import { SOL_ADDR, newKey, pdb } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
const COLS = "id, name, website, payout_wallet, key_prefix, status, webhook_url, webhook_events, created_at, last_used_at";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const db = pdb();
  const { data } = await db.from("partners").select(COLS).eq("owner", s.wallet).order("created_at");
  const apps = (data ?? []) as { id: string }[];
  const stats = await Promise.all(apps.map(async (a) => {
    const [sw, la] = await Promise.all([
      db.from("partner_swaps").select("id", { count: "exact", head: true }).eq("partner_id", a.id).not("signature", "is", null),
      db.from("partner_launches").select("token_id", { count: "exact", head: true }).eq("partner_id", a.id),
    ]);
    return { swaps: sw.count ?? 0, launches: la.count ?? 0 };
  }));
  return NextResponse.json({ apps: apps.map((a, i) => ({ ...a, ...stats[i] })) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "dev-create", 10, 3600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; website?: unknown; payout_wallet?: unknown };
  const name = String(b.name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40);
  const website = String(b.website ?? "").trim().slice(0, 200);
  const payout = String(b.payout_wallet ?? s.wallet).trim();
  if (!name) return NextResponse.json({ error: "Give your app a name" }, { status: 400 });
  if (website && !/^https:\/\/[^\s]+$/.test(website)) return NextResponse.json({ error: "Website must start with https://" }, { status: 400 });
  if (!SOL_ADDR.test(payout)) return NextResponse.json({ error: "Payout wallet must be a Solana address" }, { status: 400 });
  const db = pdb();
  const { count } = await db.from("partners").select("id", { count: "exact", head: true }).eq("owner", s.wallet);
  if ((count ?? 0) >= 5) return NextResponse.json({ error: "5 apps maximum per account" }, { status: 400 });
  const k = newKey();
  const { data, error } = await db.from("partners").insert({ owner: s.wallet, name, website: website || null, payout_wallet: payout, key_hash: k.hash, key_prefix: k.prefix }).select(COLS).single();
  if (error) return NextResponse.json({ error: "Could not create your app right now" }, { status: 500 });
  return NextResponse.json({ app: data, key: k.key });
}
