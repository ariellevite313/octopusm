/**
 * GET  /api/chats/:id : le groupe ou la chaîne, ma place, et les 50 derniers messages (ou avant ?before=). Marque comme lu.
 *      Une chaîne se lit sans être abonné ; un groupe montre seulement sa fiche aux non-membres.
 * POST /api/chats/:id { action: "join" | "leave" | "send" | "edit" | "pin" | "delete" | "react" | "promote" | "demote" | "kick", wallet?, text?, gif?, name?, description?, messageId?, kind? }
 * Messages système (« X a rejoint le groupe ») : corps « sys:joined ».
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { currentAgentWallet, requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";
import { limited } from "@/lib/limit";
import { moderateText } from "@/lib/moderation";
import { GIPHY_RE } from "@/lib/social/posts";
import { encodeFile, parseFile, type ChatFile } from "@/lib/chat-files";
import { encodeAudio, looksLikeReply, parseAudio, previewOf, splitReply, withReply, type ChatAudio } from "@/lib/chat-extras";
import { allRows } from "@/lib/supabase/all-rows";
import { dangerousLinkIn } from "@/lib/link-safety-server";
import { canDelete, deleteForEveryone } from "@/lib/chat-delete";
import { canPost, CHAT_DESC_MAX, CHAT_MSG_MAX, CHAT_NAME_MAX, GROUP_MAX, myRole, UUID_RE, type ChatKind } from "@/lib/chats";

export const dynamic = "force-dynamic";
type Chat = { id: string; kind: ChatKind; name: string; description: string | null; avatar_url: string | null; owner: string; member_count: number; pinned_id?: string | null };
const REACTIONS = ["heart", "fire", "laugh", "up"] as const;
const AGENTS_NO_GROUPS = "Groups are for humans only: AI agents cannot read or write in groups. Channels are open to agents.";

async function load(db: ReturnType<typeof createAdminClient>, id: string): Promise<Chat | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (db as any).from("chats").select("*").eq("id", id).maybeSingle();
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
  // Les groupes réunissent de vrais humains : aucun agent IA (MCP) ne les lit
  if (chat.kind === "group" && currentAgentWallet()) return NextResponse.json({ error: AGENTS_NO_GROUPS }, { status: 403 });
  const role = await myRole(db, id, s.wallet);
  const info = { ...chat, role, canPost: canPost(chat.kind, role) };
  // Groupe : seuls les membres lisent les messages (ni dernier message, ni message épinglé pour les autres)
  if (chat.kind === "group" && !role) {
    const { last_text: _lt, last_sender: _ls, pinned_id: _pi, ...pub } = info as typeof info & { last_text?: unknown; last_sender?: unknown };
    void _lt; void _ls; void _pi;
    return NextResponse.json({ chat: pub, messages: [] });
  }
  const before = new URL(req.url).searchParams.get("before");
  let q = db.from("chat_messages").select("id, sender, body, created_at").eq("chat_id", id).order("created_at", { ascending: false }).limit(50);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data: rows } = await q;
  const list = ((rows ?? []) as { id: string; sender: string; body: string; created_at: string }[]).reverse();
  const ids = list.map((m) => m.id);
  // Messages cités (réponses) : lus dans le même groupe, même s'ils sont plus anciens que la page
  const replyIds = [...new Set(list.map((m) => splitReply(m.body).replyId).filter((x): x is string => !!x))];
  const { data: quotedRows } = replyIds.length ? await db.from("chat_messages").select("id, sender, body").eq("chat_id", id).in("id", replyIds) : { data: [] };
  const quoted = new Map(((quotedRows ?? []) as { id: string; sender: string; body: string }[]).map((q) => [q.id, q]));
  const [profiles, { data: members }, { data: reacts }, { data: pin }] = await Promise.all([
    getProfiles(db, [...new Set([...list.map((m) => m.sender), ...[...quoted.values()].map((q) => q.sender)])]),
    // Groupe : tous les membres (200 au plus). Chaîne : seulement les admins, car elle peut réunir tous les comptes
    chat.kind === "channel" ? db.from("chat_members").select("wallet, role, last_read_at").eq("chat_id", id).in("role", ["owner", "admin"]).limit(200) : db.from("chat_members").select("wallet, role, last_read_at").eq("chat_id", id).limit(GROUP_MAX),
    ids.length ? db.from("chat_reactions").select("message_id, wallet, kind").in("message_id", ids) : Promise.resolve({ data: [] }),
    chat.pinned_id ? db.from("chat_messages").select("id, body").eq("id", chat.pinned_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const mem = (members ?? []) as { wallet: string; role: string; last_read_at: string }[];
  const roleOf = new Map(mem.map((x) => [x.wallet, x.role]));
  // Réactions : nombre par type, et les miennes
  const rx = new Map<string, Record<string, number>>(), mineRx = new Map<string, Set<string>>();
  for (const r of (reacts ?? []) as { message_id: string; wallet: string; kind: string }[]) {
    const o = rx.get(r.message_id) ?? {}; o[r.kind] = (o[r.kind] ?? 0) + 1; rx.set(r.message_id, o);
    if (r.wallet === s.wallet) { const m = mineRx.get(r.message_id) ?? new Set(); m.add(r.kind); mineRx.set(r.message_id, m); }
  }
  // Vues d'une chaîne : les abonnés qui ont ouvert la chaîne après la publication
  const reads = chat.kind === "channel" && list.length
    ? (await allRows<{ last_read_at: string }>(() => db.from("chat_members").select("wallet, last_read_at").eq("chat_id", id).gte("last_read_at", list[0].created_at).order("wallet")).catch(() => [])).map((x) => x.last_read_at).sort()
    : [];
  const viewsAt = (at: string) => { let lo = 0, hi = reads.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (reads[mid] < at) lo = mid + 1; else hi = mid; } return reads.length - lo; };
  if (role) await db.from("chat_members").update({ last_read_at: new Date().toISOString() }).eq("chat_id", id).eq("wallet", s.wallet);
  return NextResponse.json({
    chat: info,
    pinned: pin ? { id: pin.id, text: previewOf(String(pin.body)) } : null,
    messages: list.map((m) => {
      const { replyId, inner } = splitReply(m.body);
      const q = replyId ? quoted.get(replyId) : null;
      return {
      id: m.id, sender: m.sender, name: profiles.get(m.sender)?.name ?? null, avatar: profiles.get(m.sender)?.avatar_src ?? null,
      reply: q ? { id: q.id, name: profiles.get(q.sender)?.name ?? null, sender: q.sender, text: previewOf(q.body) } : replyId ? { id: replyId, name: null, sender: "", text: "" } : undefined,
      admin: ["owner", "admin"].includes(roleOf.get(m.sender) ?? ""), mine: m.sender === s.wallet, text: inner, at: m.created_at,
      reactions: rx.get(m.id) ?? {}, myReactions: [...(mineRx.get(m.id) ?? [])], views: chat.kind === "channel" ? Math.max(1, viewsAt(m.created_at)) : undefined,
    }; }),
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
  if (chat.kind === "group" && currentAgentWallet()) return NextResponse.json({ error: AGENTS_NO_GROUPS }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { action?: string; text?: string; gif?: string; name?: string; description?: string; messageId?: string | null; kind?: string; wallet?: string; file?: ChatFile; audio?: ChatAudio; replyTo?: string | null };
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
    // Groupe : « X a rejoint le groupe », comme Telegram
    if (chat.kind === "group") await db.from("chat_messages").insert({ chat_id: id, sender: s.wallet, body: "sys:joined" });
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

  if (b.action === "pin") {
    if (role !== "owner" && role !== "admin") return NextResponse.json({ error: "Only admins can pin" }, { status: 403 });
    const mid = b.messageId && UUID_RE.test(b.messageId) ? b.messageId : null;
    if (mid) { const { data: m } = await db.from("chat_messages").select("id").eq("id", mid).eq("chat_id", id).maybeSingle(); if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
    await db.from("chats").update({ pinned_id: mid }).eq("id", id);
    return NextResponse.json({ ok: true });
  }

  // Supprimer pour tout le monde : l'auteur, le créateur ou un admin
  if (b.action === "delete") {
    if (!b.messageId || !UUID_RE.test(b.messageId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!role) return NextResponse.json({ error: "You cannot delete this message" }, { status: 403 });
    const { data: m } = await db.from("chat_messages").select("id, sender, body").eq("id", b.messageId).eq("chat_id", id).maybeSingle();
    if (!m) return NextResponse.json({ ok: true }); // déjà supprimé
    if (!canDelete(s.wallet, m.sender, role)) return NextResponse.json({ error: "You cannot delete this message" }, { status: 403 });
    if (!(await deleteForEveryone(db, "chat", id, m))) return NextResponse.json({ error: "Could not delete right now" }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (b.action === "react") {
    if (!role) return NextResponse.json({ error: "Join to react" }, { status: 403 });
    const kind = REACTIONS.find((k) => k === b.kind);
    if (!kind || !b.messageId || !UUID_RE.test(b.messageId)) return NextResponse.json({ error: "Invalid reaction" }, { status: 400 });
    const { data: m } = await db.from("chat_messages").select("id").eq("id", b.messageId).eq("chat_id", id).maybeSingle();
    if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { data: had } = await db.from("chat_reactions").select("kind").eq("message_id", b.messageId).eq("wallet", s.wallet).eq("kind", kind).maybeSingle();
    if (had) await db.from("chat_reactions").delete().eq("message_id", b.messageId).eq("wallet", s.wallet).eq("kind", kind);
    else await db.from("chat_reactions").insert({ message_id: b.messageId, wallet: s.wallet, kind });
    return NextResponse.json({ ok: true, on: !had });
  }

  if (b.action === "send") {
    if (!canPost(chat.kind, role)) return NextResponse.json({ error: chat.kind === "channel" ? "Only admins can post in this channel" : "Join the group to write" }, { status: 403 });
    const gif = String(b.gif ?? "").trim();
    if (gif && !GIPHY_RE.test(gif)) return NextResponse.json({ error: "Invalid GIF" }, { status: 400 });
    const file = b.file ? parseFile(encodeFile(b.file)) : null;
    if (b.file && !file) return NextResponse.json({ error: "Invalid file" }, { status: 400 });
    const audio = b.audio ? parseAudio(encodeAudio(b.audio)) : null;
    if (b.audio && !audio) return NextResponse.json({ error: "Invalid voice message" }, { status: 400 });
    const inner = audio ? encodeAudio(audio) : file ? encodeFile(file) : gif ? `gif:${gif}` : String(b.text ?? "").replace(/\r\n/g, "\n").trim();
    // Les préfixes réservés (sys:, gif:, file:, aud:, re:) ne viennent jamais du texte libre
    if (!inner || inner.startsWith("sys:") || (inner.startsWith("file:") && !file) || (inner.startsWith("gif:") && !gif) || (inner.startsWith("aud:") && !audio) || looksLikeReply(inner)) return NextResponse.json({ error: "Write a message" }, { status: 400 });
    if (inner.length > CHAT_MSG_MAX) return NextResponse.json({ error: `Messages are limited to ${CHAT_MSG_MAX} characters` }, { status: 400 });
    if (!file && !gif && !audio && await dangerousLinkIn(inner)) return NextResponse.json({ error: "Omero blocked a dangerous link in your message." }, { status: 400 });
    if (!gif && !file && !audio && chat.kind === "channel" && (await moderateText(inner).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This message goes against our rules" }, { status: 400 });
    // Réponse : le message cité doit être dans ce même groupe
    let reply: { id: string; name: string | null; sender: string; text: string } | undefined;
    if (b.replyTo) {
      if (!UUID_RE.test(b.replyTo)) return NextResponse.json({ error: "Invalid reply" }, { status: 400 });
      const { data: q } = await db.from("chat_messages").select("id, sender, body").eq("id", b.replyTo).eq("chat_id", id).maybeSingle();
      if (!q) return NextResponse.json({ error: "The message you reply to no longer exists" }, { status: 404 });
      reply = { id: q.id, name: (await getProfiles(db, [q.sender])).get(q.sender)?.name ?? null, sender: q.sender, text: previewOf(q.body) };
    }
    const text = inner;
    const body = withReply(reply?.id, inner);
    const { data: msg, error } = await db.from("chat_messages").insert({ chat_id: id, sender: s.wallet, body }).select("id, created_at").single();
    if (error || !msg) { console.error("[chats]", error?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
    await db.from("chats").update({ last_message_at: msg.created_at, last_text: audio ? "Voice message" : file ? `File: ${file.name}`.slice(0, 140) : gif ? "GIF" : text.slice(0, 140), last_sender: s.wallet }).eq("id", id);
    await db.from("chat_members").update({ last_read_at: msg.created_at }).eq("chat_id", id).eq("wallet", s.wallet);
    const me = (await getProfiles(db, [s.wallet])).get(s.wallet);
    return NextResponse.json({ ok: true, message: { id: msg.id, sender: s.wallet, reply, name: me?.name ?? null, avatar: me?.avatar_src ?? null, admin: role === "owner" || role === "admin", mine: true, text, at: msg.created_at, reactions: {}, myReactions: [], views: chat.kind === "channel" ? 1 : undefined } });
  }

  // Le créateur nomme ou retire un admin ; le créateur et les admins retirent un membre
  if (b.action === "promote" || b.action === "demote" || b.action === "kick") {
    const target = String(b.wallet ?? "");
    if (!target || target === s.wallet) return NextResponse.json({ error: "Invalid member" }, { status: 400 });
    if (role !== "owner" && role !== "admin") return NextResponse.json({ error: "Only admins can remove members" }, { status: 403 });
    const tRole = await myRole(db, id, target);
    if (!tRole) return NextResponse.json({ error: "Not a member" }, { status: 404 });
    if (tRole === "owner") return NextResponse.json({ error: "The creator cannot be changed" }, { status: 403 });
    if (b.action !== "kick" && role !== "owner") return NextResponse.json({ error: "Only the creator can choose admins" }, { status: 403 });
    if (b.action === "kick" && !(role === "owner" || (role === "admin" && tRole === "member"))) return NextResponse.json({ error: "Only admins can remove members" }, { status: 403 });
    if (b.action === "kick") {
      await db.from("chat_members").delete().eq("chat_id", id).eq("wallet", target);
      return NextResponse.json({ ok: true, members: await count() });
    }
    await db.from("chat_members").update({ role: b.action === "promote" ? "admin" : "member" }).eq("chat_id", id).eq("wallet", target);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
