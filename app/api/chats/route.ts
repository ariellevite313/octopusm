/**
 * GET  /api/chats : mes groupes et chaînes (le plus récent d'abord), avec les non-lus.
 * POST /api/chats { kind: "group" | "channel", name, description } : en crée un. Réservé aux comptes vérifiés (1000 Omero).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { moderateText } from "@/lib/moderation";
import { CHAT_DESC_MAX, CHAT_NAME_MAX, isVerified } from "@/lib/chats";

export const dynamic = "force-dynamic";

type Row = { id: string; kind: string; name: string; description: string | null; avatar_url: string | null; member_count: number; last_message_at: string; last_text: string | null };

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: mine, error } = await db.from("chat_members").select("chat_id, role, last_read_at").eq("wallet", s.wallet).limit(300);
  if (error) return NextResponse.json({ items: [], verified: await isVerified(db, s.wallet).catch(() => false) });
  const m = (mine ?? []) as { chat_id: string; role: string; last_read_at: string }[];
  const ids = m.map((x) => x.chat_id);
  const [{ data: chats }, verified] = await Promise.all([
    ids.length ? db.from("chats").select("id, kind, name, description, avatar_url, member_count, last_message_at, last_text").in("id", ids) : Promise.resolve({ data: [] }),
    isVerified(db, s.wallet).catch(() => false),
  ]);
  const read = new Map(m.map((x) => [x.chat_id, x]));
  const items = ((chats ?? []) as Row[])
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
    .map((c) => ({ ...c, role: read.get(c.id)?.role ?? "member", unread: c.last_message_at > (read.get(c.id)?.last_read_at ?? "") ? 1 : 0 }));
  return NextResponse.json({ items, verified });
}

export async function POST(req: Request) {
  { const lim = await limited(req, "chat-create", 5, 3_600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  if (!(await isVerified(db, s.wallet))) return NextResponse.json({ error: "Only verified accounts (1000 Omero or more) can create groups and channels" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { kind?: string; name?: string; description?: string };
  const kind = b.kind === "channel" ? "channel" : b.kind === "group" ? "group" : null;
  const name = String(b.name ?? "").trim().slice(0, CHAT_NAME_MAX);
  const description = String(b.description ?? "").trim().slice(0, CHAT_DESC_MAX) || null;
  if (!kind) return NextResponse.json({ error: "Choose group or channel" }, { status: 400 });
  if (name.length < 2) return NextResponse.json({ error: "Give it a name" }, { status: 400 });
  if ((await moderateText(`${name}\n${description ?? ""}`).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This name is not allowed" }, { status: 400 });
  const { data: chat, error } = await db.from("chats").insert({ kind, name, description, owner: s.wallet, last_text: null }).select("id").single();
  if (error || !chat) { console.error("[chats]", error?.message); return NextResponse.json({ error: "Could not create it right now" }, { status: 500 }); }
  await db.from("chat_members").insert({ chat_id: chat.id, wallet: s.wallet, role: "owner" });
  return NextResponse.json({ ok: true, id: chat.id });
}
