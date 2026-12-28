/**
 * GET  /api/messages/:wallet  : la conversation avec ce wallet (50 derniers messages, ou avant ?before=), marque mes reçus comme lus.
 * POST /api/messages/:wallet { text } ou { gif } (lien GIPHY) : envoie un message. Un GIF est gardé comme « gif:<lien> ». Seulement entre abonnés mutuels, et si le destinataire accepte les messages.
 * DELETE /api/messages/:wallet?id= : retire un de MES messages pour les deux personnes.
 * Messages gardés dans la base d'OM (pas sur la blockchain).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { getProfiles } from "@/lib/profiles";
import { GIPHY_RE, normWallet } from "@/lib/social/posts";
import { DM_MAX, dmBlock, dmPair, validWallet } from "@/lib/dm";
import { encodeFile, parseFile, type ChatFile } from "@/lib/chat-files";
import { encodeAudio, looksLikeReply, parseAudio, previewOf, splitReply, withReply, type ChatAudio } from "@/lib/chat-extras";
import { deleteForEveryone } from "@/lib/chat-delete";
import { UUID_RE } from "@/lib/chats";
import { dangerousLinkIn } from "@/lib/link-safety-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const other = normWallet(decodeURIComponent((await params).wallet));
  if (!validWallet(other) || other === s.wallet) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [a, b] = dmPair(s.wallet, other);
  const before = new URL(req.url).searchParams.get("before");
  const [{ data: conv }, block, profiles, { data: seenRow }] = await Promise.all([
    db.from("dm_conversations").select("id").eq("a", a).eq("b", b).maybeSingle(),
    dmBlock(db, s.wallet, other),
    getProfiles(db, [other]),
    db.from("wallets").select("last_connected_at, latest_activity_at").eq("address", other).maybeSingle(),
  ]);
  const p = profiles.get(other);
  // « vu à » : sa dernière connexion ou activité, ou la dernière fois qu'il a lu un de mes messages
  const seenAt = (more: (string | null | undefined)[] = []) => [seenRow?.last_connected_at, seenRow?.latest_activity_at, ...more].filter(Boolean).sort().pop() ?? null;
  const peer = { wallet: other, name: p?.name ?? null, username: p?.username ?? null, avatar: p?.avatar_src ?? null, lastSeen: seenAt() as string | null };
  if (!conv) return NextResponse.json({ peer, canMessage: !block, block, messages: [] });
  let q = db.from("dm_messages").select("id, sender, body, created_at, read_at").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(50);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data: rows } = await q;
  // Mes messages reçus deviennent lus
  await db.from("dm_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", conv.id).neq("sender", s.wallet).is("read_at", null);
  const list = ((rows ?? []) as { id: string; sender: string; body: string; created_at: string; read_at: string | null }[]).reverse();
  peer.lastSeen = seenAt(list.filter((m) => m.sender === s.wallet).map((m) => m.read_at));
  // Messages cités (réponses) de cette conversation
  const replyIds = [...new Set(list.map((m) => splitReply(m.body).replyId).filter((x): x is string => !!x))];
  const { data: quotedRows } = replyIds.length ? await db.from("dm_messages").select("id, sender, body").eq("conversation_id", conv.id).in("id", replyIds) : { data: [] };
  const quoted = new Map(((quotedRows ?? []) as { id: string; sender: string; body: string }[]).map((q) => [q.id, q]));
  const messages = list.map((m) => {
    const { replyId, inner } = splitReply(m.body);
    const q = replyId ? quoted.get(replyId) : null;
    return { id: m.id, mine: m.sender === s.wallet, text: inner, at: m.created_at, read: !!m.read_at, reply: q ? { id: q.id, mine: q.sender === s.wallet, text: previewOf(q.body) } : replyId ? { id: replyId, mine: false, text: "" } : undefined };
  });
  return NextResponse.json({ peer, canMessage: !block, block, messages });
}

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  { const lim = await limited(req, "dm-send", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const other = normWallet(decodeURIComponent((await params).wallet));
  if (!validWallet(other) || other === s.wallet) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { text?: string; gif?: string; file?: ChatFile; audio?: ChatAudio; replyTo?: string | null } | null;
  const gif = String(body?.gif ?? "").trim();
  if (gif && !GIPHY_RE.test(gif)) return NextResponse.json({ error: "Invalid GIF" }, { status: 400 });
  // Fichier (PDF ou document) déjà déposé par /api/chat-files
  const file = body?.file ? parseFile(encodeFile(body.file)) : null;
  if (body?.file && !file) return NextResponse.json({ error: "Invalid file" }, { status: 400 });
  const audio = body?.audio ? parseAudio(encodeAudio(body.audio)) : null;
  if (body?.audio && !audio) return NextResponse.json({ error: "Invalid voice message" }, { status: 400 });
  const text = audio ? encodeAudio(audio) : file ? encodeFile(file) : gif ? `gif:${gif}` : String(body?.text ?? "").replace(/\r\n/g, "\n").trim();
  // Les préfixes réservés (sys:, gif:, file:, aud:, re:) ne viennent jamais du texte libre
  if (!text || text.startsWith("sys:") || (text.startsWith("file:") && !file) || (text.startsWith("gif:") && !gif) || (text.startsWith("aud:") && !audio) || looksLikeReply(text)) return NextResponse.json({ error: "Write a message" }, { status: 400 });
  if (text.length > DM_MAX) return NextResponse.json({ error: `Messages are limited to ${DM_MAX} characters` }, { status: 400 });
  if (!file && !gif && !audio && await dangerousLinkIn(text)) return NextResponse.json({ error: "Omero blocked a dangerous link in your message." }, { status: 400 });
  if (body?.replyTo && !UUID_RE.test(body.replyTo)) return NextResponse.json({ error: "Invalid reply" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const block = await dmBlock(db, s.wallet, other);
  if (block === "not_mutual") return NextResponse.json({ error: "You can only message people who follow you back" }, { status: 403 });
  if (block === "closed") return NextResponse.json({ error: "This person does not accept messages" }, { status: 403 });
  const [a, b] = dmPair(s.wallet, other);
  const now = new Date().toISOString();
  const { data: conv, error: cErr } = await db.from("dm_conversations")
    .upsert({ a, b, last_message_at: now, last_text: audio ? "Voice message" : file ? `File: ${file.name}`.slice(0, 140) : gif ? "GIF" : text.slice(0, 140), last_sender: s.wallet }, { onConflict: "a,b" })
    .select("id").single();
  if (cErr || !conv) { console.error("[messages]", cErr?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
  // Réponse : le message cité doit être dans cette même conversation
  let reply: { id: string; mine: boolean; text: string } | undefined;
  if (body?.replyTo) {
    const { data: q } = await db.from("dm_messages").select("id, sender, body").eq("id", body.replyTo).eq("conversation_id", conv.id).maybeSingle();
    if (!q) return NextResponse.json({ error: "The message you reply to no longer exists" }, { status: 404 });
    reply = { id: q.id, mine: q.sender === s.wallet, text: previewOf(q.body) };
  }
  const { data: msg, error } = await db.from("dm_messages").insert({ conversation_id: conv.id, sender: s.wallet, body: withReply(reply?.id, text) }).select("id, created_at").single();
  if (error || !msg) { console.error("[messages]", error?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
  return NextResponse.json({ ok: true, message: { id: msg.id, mine: true, text, at: msg.created_at, read: false, reply } });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  { const lim = await limited(req, "dm-delete", 40, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const other = normWallet(decodeURIComponent((await params).wallet));
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!validWallet(other) || other === s.wallet || !UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const [a, b] = dmPair(s.wallet, other);
  const { data: conv } = await db.from("dm_conversations").select("id").eq("a", a).eq("b", b).maybeSingle();
  if (!conv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: m } = await db.from("dm_messages").select("id, sender, body").eq("id", id).eq("conversation_id", conv.id).maybeSingle();
  if (!m) return NextResponse.json({ ok: true }); // déjà supprimé
  if (m.sender !== s.wallet) return NextResponse.json({ error: "You cannot delete this message" }, { status: 403 });
  if (!(await deleteForEveryone(db, "dm", conv.id, m))) return NextResponse.json({ error: "Could not delete right now" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
