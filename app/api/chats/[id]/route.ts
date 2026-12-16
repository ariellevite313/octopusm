/**
 * GET  /api/chats/:id : le groupe ou la chaîne, ma place, et les 50 derniers messages (ou avant ?before=). Marque comme lu.
 *      Une chaîne se lit sans être abonné ; un groupe montre seulement sa fiche aux non-membres.
 * POST /api/chats/:id { action: "join" | "leave" | "send" | "edit", text?, gif?, name?, description? }
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";
import { limited } from "@/lib/limit";
import { moderateText } from "@/lib/moderation";
import { GIPHY_RE } from "@/lib/social/posts";
import { canPost, CHAT_DESC_MAX, CHAT_MSG_MAX, CHAT_NAME_MAX, GROUP_MAX, myRole, UUID_RE, type ChatKind } from "@/lib/chats";

export const dynamic = "force-dynamic";
type Chat = { id: string; kind: ChatKind; name: string; description: string | null; avatar_url: string | null; owner: string; member_count: number };

async function load(db: ReturnType<typeof createAdminClient>, id: string): Promise<Chat | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (db as any).from("chats").select("id, kind, name, description, avatar_url, owner, member_count").eq("id", id).maybeSingle();
  return (data as Chat | null) ?? null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const id = (await params).id;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const chat = await load(db, id);
  if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const role = await myRole(db, id, s.wallet);
  const info = { ...chat, role, canPost: canPost(chat.kind, role) };
  // Groupe : seuls les membres lisent les messages
  if (chat.kind === "group" && !role) return NextResponse.json({ chat: info, messages: [] });
  const before = new URL(req.url).searchParams.get("before");
  let q = db.from("chat_messages").select("id, sender, body, created_at").eq("chat_id", id).order("created_at", { ascending: false }).limit(50);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data: rows } = await q;
  const list = ((rows ?? []) as { id: string; sender: string; body: string; created_at: string }[]).reverse();
  const profiles = await getProfiles(db, [...new Set(list.map((m) => m.sender))]);
  if (role) await db.from("chat_members").update({ last_read_at: new Date().toISOString() }).eq("chat_id", id).eq("wallet", s.wallet);
  return NextResponse.json({
    chat: info,
    messages: list.map((m) => ({ id: m.id, sender: m.sender, name: profiles.get(m.sender)?.name ?? null, avatar: profiles.get(m.sender)?.avatar_src ?? null, mine: m.sender === s.wallet, text: m.body, at: m.created_at })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "chat-act", 40, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const id = (await params).id;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const chat = await load(db, id);
  if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => ({}))) as { action?: string; text?: string; gif?: string; name?: string; description?: string };
  const role = await myRole(db, id, s.wallet);
  const count = async () => {
    const { count: n } = await db.from("chat_members").select("wallet", { count: "exact", head: true }).eq("chat_id", id);
    await db.from("chats").update({ member_count: n ?? 0 }).eq("id", id);
    return n ?? 0;
  };

  if (b.action === "join") {
    if (role) return NextResponse.json({ ok: true, role });
    if (chat.kind === "group" && chat.member_count >= GROUP_MAX) return NextResponse.json({ error: `This group is full (${GROUP_MAX} members)` }, { status: 403 });
    const { error } = await db.from("chat_members").insert({ chat_id: id, wallet: s.wallet, role: "member" });
    if (error) return NextResponse.json({ error: "Could not join right now" }, { status: 500 });
    return NextResponse.json({ ok: true, role: "member", members: await count() });
  }

  if (b.action === "leave") {
    if (!role) return NextResponse.json({ ok: true });
    if (role === "owner") return NextResponse.json({ error: "The creator cannot leave" }, { status: 400 });
    await db.from("chat_members").delete().eq("chat_id", id).eq("wallet", s.wallet);
    return NextResponse.json({ ok: true, members: await count() });
  }

  if (b.action === "edit") {
    if (role !== "owner" && role !== "admin") return NextResponse.json({ error: "Only admins can edit" }, { status: 403 });
    const patch: Record<string, string | null> = {};
    if (typeof b.name === "string") { const n = b.name.trim().slice(0, CHAT_NAME_MAX); if (n.length < 2) return NextResponse.json({ error: "Give it a name" }, { status: 400 }); patch.name = n; }
    if (typeof b.description === "string") patch.description = b.description.trim().slice(0, CHAT_DESC_MAX) || null;
    if ((await moderateText(`${patch.name ?? ""}\n${patch.description ?? ""}`).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This name is not allowed" }, { status: 400 });
    await db.from("chats").update(patch).eq("id", id);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "send") {
    if (!canPost(chat.kind, role)) return NextResponse.json({ error: chat.kind === "channel" ? "Only admins can post in this channel" : "Join the group to write" }, { status: 403 });
    const gif = String(b.gif ?? "").trim();
    if (gif && !GIPHY_RE.test(gif)) return NextResponse.json({ error: "Invalid GIF" }, { status: 400 });
    const text = gif ? `gif:${gif}` : String(b.text ?? "").replace(/\r\n/g, "\n").trim();
    if (!text) return NextResponse.json({ error: "Write a message" }, { status: 400 });
    if (text.length > CHAT_MSG_MAX) return NextResponse.json({ error: `Messages are limited to ${CHAT_MSG_MAX} characters` }, { status: 400 });
    if (!gif && chat.kind === "channel" && (await moderateText(text).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This message goes against our rules" }, { status: 400 });
    const { data: msg, error } = await db.from("chat_messages").insert({ chat_id: id, sender: s.wallet, body: text }).select("id, created_at").single();
    if (error || !msg) { console.error("[chats]", error?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
    await db.from("chats").update({ last_message_at: msg.created_at, last_text: gif ? "GIF" : text.slice(0, 140) }).eq("id", id);
    await db.from("chat_members").update({ last_read_at: msg.created_at }).eq("chat_id", id).eq("wallet", s.wallet);
    const me = (await getProfiles(db, [s.wallet])).get(s.wallet);
    return NextResponse.json({ ok: true, message: { id: msg.id, sender: s.wallet, name: me?.name ?? null, avatar: me?.avatar_src ?? null, mine: true, text, at: msg.created_at } });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
