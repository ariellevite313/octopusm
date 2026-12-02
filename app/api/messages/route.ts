/** GET /api/messages : mes conversations (la plus récente d'abord), avec l'autre profil et les non-lus. */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: convs, error } = await db.from("dm_conversations").select("id, a, b, last_message_at, last_text, last_sender")
    .or(`a.eq.${s.wallet},b.eq.${s.wallet}`).order("last_message_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ items: [] });
  const list = (convs ?? []) as { id: string; a: string; b: string; last_message_at: string; last_text: string | null; last_sender: string | null }[];
  const others = list.map((c) => (c.a === s.wallet ? c.b : c.a));
  const [profiles, unread] = await Promise.all([
    getProfiles(db, others),
    list.length ? db.from("dm_messages").select("conversation_id").in("conversation_id", list.map((c) => c.id)).is("read_at", null).neq("sender", s.wallet).limit(5000) : Promise.resolve({ data: [] }),
  ]);
  const count = new Map<string, number>();
  for (const r of (unread.data ?? []) as { conversation_id: string }[]) count.set(r.conversation_id, (count.get(r.conversation_id) ?? 0) + 1);
  return NextResponse.json({
    items: list.map((c, i) => {
      const w = others[i], p = profiles.get(w);
      return { wallet: w, name: p?.name ?? null, avatar: p?.avatar_src ?? null, lastText: c.last_text, lastAt: c.last_message_at, mine: c.last_sender === s.wallet, unread: count.get(c.id) ?? 0 };
    }),
  });
}
