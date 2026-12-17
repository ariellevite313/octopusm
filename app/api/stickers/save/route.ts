/**
 * Favoris de stickers (comme WhatsApp : appuyer sur un sticker reçu, puis « Ajouter aux favoris »).
 * POST   /api/stickers/save { url } : enregistre (stickers OM, GIPHY ou créés par quelqu'un).
 * DELETE /api/stickers/save?url=… : retire des favoris.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { GIPHY_RE } from "@/lib/social/posts";

const MAX = 200;

export async function POST(req: Request) {
  { const lim = await limited(req, "sticker-save", 60, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  if (!url || !GIPHY_RE.test(url)) return NextResponse.json({ error: "Invalid sticker" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { count } = await admin.from("sticker_saves").select("url", { count: "exact", head: true }).eq("wallet", s.wallet);
  if ((count ?? 0) >= MAX) return NextResponse.json({ error: "You have too many favorite stickers. Remove some first." }, { status: 400 });
  await admin.from("sticker_saves").upsert({ wallet: s.wallet, url }, { onConflict: "wallet,url", ignoreDuplicates: true });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const url = new URL(req.url).searchParams.get("url") ?? "";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (createAdminClient() as any).from("sticker_saves").delete().eq("wallet", s.wallet).eq("url", url);
  return NextResponse.json({ ok: true });
}
