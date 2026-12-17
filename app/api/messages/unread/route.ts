/** GET /api/messages/unread : nombre de messages reçus non lus (pastille). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { normWallet } from "@/lib/social/posts";

export const dynamic = "force-dynamic";

export async function GET() {
  const raw = await getWalletAddress();
  if (!raw) return NextResponse.json({ count: 0 });
  const me = normWallet(raw);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: convs } = await db.from("dm_conversations").select("id").or(`a.eq.${me},b.eq.${me}`).limit(500).then((r: unknown) => r, () => ({ data: [] }));
  const ids = ((convs ?? []) as { id: string }[]).map((c) => c.id);
  let dms = 0;
  if (ids.length) {
    const { count } = await db.from("dm_messages").select("id", { count: "exact", head: true }).in("conversation_id", ids).is("read_at", null).neq("sender", me);
    dms = count ?? 0;
  }
  // Groupes : messages reçus depuis ma dernière lecture (sans les miens)
  let groups = 0;
  try {
    const { data: mine } = await db.from("chat_members").select("chat_id, last_read_at").eq("wallet", me).limit(300);
    const m = (mine ?? []) as { chat_id: string; last_read_at: string }[];
    if (m.length) {
      const { data: kinds } = await db.from("chats").select("id").eq("kind", "group").in("id", m.map((x) => x.chat_id));
      const grp = new Set(((kinds ?? []) as { id: string }[]).map((c) => c.id));
      const mm = m.filter((x) => grp.has(x.chat_id));
      if (mm.length) {
        const minRead = mm.reduce((a, x) => (x.last_read_at < a ? x.last_read_at : a), new Date().toISOString());
        const { data: fresh } = await db.from("chat_messages").select("chat_id, created_at").in("chat_id", mm.map((x) => x.chat_id)).gt("created_at", minRead).neq("sender", me).limit(2000);
        const read = new Map(mm.map((x) => [x.chat_id, x.last_read_at]));
        for (const f of (fresh ?? []) as { chat_id: string; created_at: string }[]) if (f.created_at > (read.get(f.chat_id) ?? "")) groups++;
      }
    }
  } catch { /* sans groupes */ }
  return NextResponse.json({ count: dms + groups, dms, groups });
}
