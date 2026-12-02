/** GET/POST /api/messages/settings { open } : j'accepte (ou non) les messages privés. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data } = await db.from("wallets").select("dm_open").eq("address", s.wallet).maybeSingle().then((r: unknown) => r, () => ({ data: null }));
  return NextResponse.json({ open: data?.dm_open !== false });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "dm-settings", 20, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const body = (await req.json().catch(() => null)) as { open?: boolean } | null;
  if (typeof body?.open !== "boolean") return NextResponse.json({ error: "Invalid value" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { error } = await db.from("wallets").update({ dm_open: body.open }).eq("address", s.wallet);
  if (error) return NextResponse.json({ error: "Could not save right now" }, { status: 500 });
  return NextResponse.json({ open: body.open });
}
