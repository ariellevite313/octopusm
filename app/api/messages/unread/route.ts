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
  if (!ids.length) return NextResponse.json({ count: 0 });
  const { count } = await db.from("dm_messages").select("id", { count: "exact", head: true }).in("conversation_id", ids).is("read_at", null).neq("sender", me);
  return NextResponse.json({ count: count ?? 0 });
}
