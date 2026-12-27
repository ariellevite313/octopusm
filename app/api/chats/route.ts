/**
 * GET  /api/chats : mes groupes et chaînes (le plus récent d'abord), avec les non-lus.
 * POST /api/chats { kind: "group" | "channel", name, description } : en crée un. Réservé aux comptes vérifiés (1000 Omero).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { currentAgentWallet, requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { moderateText } from "@/lib/moderation";
import { CHAT_DESC_MAX, CHAT_NAME_MAX, isVerified, readFrom } from "@/lib/chats";
import { OFFICIAL_CHANNEL_OWNER, OMERS_CHANNEL } from "@/lib/official";
import { getProfiles } from "@/lib/profiles";

export const dynamic = "force-dynamic";

type Row = { id: string; kind: string; name: string; description: string | null; avatar_url: string | null; member_count: number; last_message_at: string; last_text: string | null; last_sender?: string | null };

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: mine, error } = await db.from("chat_members").select("chat_id, role, last_read_at, joined_at").eq("wallet", s.wallet).limit(300);
  if (error) return NextResponse.json({ items: [], verified: await isVerified(db, s.wallet).catch(() => false) });
  const m = ((mine ?? []) as { chat_id: string; role: string; last_read_at: string; joined_at: string }[]).map((x) => ({ ...x, last_read_at: readFrom(x.last_read_at, x.joined_at) }));
  const ids = m.map((x) => x.chat_id);
  const [{ data: chats }, { data: official }, verified] = await Promise.all([
    ids.length ? db.from("chats").select("*").in("id", ids) : Promise.resolve({ data: [] }),
    // Les chaînes officielles et OMERS sont montrées à tous, même à qui n'y est pas abonné
    db.from("chats").select("*").eq("kind", "channel").or(`owner.eq.${OFFICIAL_CHANNEL_OWNER},id.eq.${OMERS_CHANNEL}`).limit(20),
    isVerified(db, s.wallet).catch(() => false),
  ]);
  const read = new Map(m.map((x) => [x.chat_id, x]));
  const joined = (chats ?? []) as Row[];
  const rows = [...joined, ...((official ?? []) as Row[]).filter((c) => !joined.some((x) => x.id === c.id))];
  // Non-lus (comme Telegram) : messages arrivés depuis ma dernière lecture, sans compter les miens
  const minRead = m.reduce((a, x) => (x.last_read_at < a ? x.last_read_at : a), new Date().toISOString());
  const { data: fresh } = rows.length ? await db.from("chat_messages").select("chat_id, sender, created_at").in("chat_id", rows.map((c) => c.id)).gt("created_at", minRead).neq("sender", s.wallet).limit(5000) : { data: [] };
  const unread = new Map<string, number>();
  for (const f of (fresh ?? []) as { chat_id: string; created_at: string }[]) if (read.has(f.chat_id) && f.created_at > (read.get(f.chat_id)?.last_read_at ?? "")) unread.set(f.chat_id, (unread.get(f.chat_id) ?? 0) + 1);
  const senders = await getProfiles(db, [...new Set(rows.map((c) => c.last_sender).filter((x): x is string => !!x))]);
  const items = rows
    .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
    .map((c) => ({ ...c, role: read.get(c.id)?.role ?? null, unread: unread.get(c.id) ?? 0, last_sender_name: c.last_sender ? (c.last_sender === s.wallet ? "me" : senders.get(c.last_sender)?.name ?? null) : null }));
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
  if (kind === "group" && currentAgentWallet()) return NextResponse.json({ error: "Groups are for humans only: AI agents cannot create them." }, { status: 403 });
  if (name.length < 2) return NextResponse.json({ error: "Give it a name" }, { status: 400 });
  if ((await moderateText(`${name}\n${description ?? ""}`).catch(() => "ok")) === "blocked") return NextResponse.json({ error: "This name is not allowed" }, { status: 400 });
  const { data: chat, error } = await db.from("chats").insert({ kind, name, description, owner: s.wallet, last_text: null }).select("id").single();
  if (error || !chat) { console.error("[chats]", error?.message); return NextResponse.json({ error: "Could not create it right now" }, { status: 500 }); }
  await db.from("chat_members").insert({ chat_id: chat.id, wallet: s.wallet, role: "owner" });
  return NextResponse.json({ ok: true, id: chat.id });
}
