/**
 * GET  /api/messages/:wallet  : la conversation avec ce wallet (50 derniers messages, ou avant ?before=), marque mes reçus comme lus.
 * POST /api/messages/:wallet { text } ou { gif } (lien GIPHY) : envoie un message. Un GIF est gardé comme « gif:<lien> ». Seulement entre abonnés mutuels, et si le destinataire accepte les messages.
 * Messages gardés dans la base d'OM (pas sur la blockchain).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { getProfiles } from "@/lib/profiles";
import { GIPHY_RE, normWallet } from "@/lib/social/posts";
import { DM_MAX, dmBlock, dmPair, validWallet } from "@/lib/dm";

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
  const [{ data: conv }, block, profiles] = await Promise.all([
    db.from("dm_conversations").select("id").eq("a", a).eq("b", b).maybeSingle(),
    dmBlock(db, s.wallet, other),
    getProfiles(db, [other]),
  ]);
  const p = profiles.get(other);
  const peer = { wallet: other, name: p?.name ?? null, avatar: p?.avatar_src ?? null };
  if (!conv) return NextResponse.json({ peer, canMessage: !block, block, messages: [] });
  let q = db.from("dm_messages").select("id, sender, body, created_at, read_at").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(50);
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt("created_at", before);
  const { data: rows } = await q;
  // Mes messages reçus deviennent lus
  await db.from("dm_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", conv.id).neq("sender", s.wallet).is("read_at", null);
  const messages = ((rows ?? []) as { id: string; sender: string; body: string; created_at: string; read_at: string | null }[]).reverse()
    .map((m) => ({ id: m.id, mine: m.sender === s.wallet, text: m.body, at: m.created_at, read: !!m.read_at }));
  return NextResponse.json({ peer, canMessage: !block, block, messages });
}

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  { const lim = await limited(req, "dm-send", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const other = normWallet(decodeURIComponent((await params).wallet));
  if (!validWallet(other) || other === s.wallet) return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { text?: string; gif?: string } | null;
  const gif = String(body?.gif ?? "").trim();
  if (gif && !GIPHY_RE.test(gif)) return NextResponse.json({ error: "Invalid GIF" }, { status: 400 });
  const text = gif ? `gif:${gif}` : String(body?.text ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return NextResponse.json({ error: "Write a message" }, { status: 400 });
  if (text.length > DM_MAX) return NextResponse.json({ error: `Messages are limited to ${DM_MAX} characters` }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const block = await dmBlock(db, s.wallet, other);
  if (block === "not_mutual") return NextResponse.json({ error: "You can only message people who follow you back" }, { status: 403 });
  if (block === "closed") return NextResponse.json({ error: "This person does not accept messages" }, { status: 403 });
  const [a, b] = dmPair(s.wallet, other);
  const now = new Date().toISOString();
  const { data: conv, error: cErr } = await db.from("dm_conversations")
    .upsert({ a, b, last_message_at: now, last_text: gif ? "GIF" : text.slice(0, 140), last_sender: s.wallet }, { onConflict: "a,b" })
    .select("id").single();
  if (cErr || !conv) { console.error("[messages]", cErr?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
  const { data: msg, error } = await db.from("dm_messages").insert({ conversation_id: conv.id, sender: s.wallet, body: text }).select("id, created_at").single();
  if (error || !msg) { console.error("[messages]", error?.message); return NextResponse.json({ error: "Could not send right now" }, { status: 500 }); }
  return NextResponse.json({ ok: true, message: { id: msg.id, mine: true, text, at: msg.created_at, read: false } });
}
