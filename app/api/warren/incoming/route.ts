/** GET /api/warren/incoming?after=ISO : pourboires $WARREN et $AURA reçus par la personne connectée depuis `after` (pour l'animation). */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { getProfiles } from "@/lib/profiles";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getWalletAddress().catch(() => null);
  if (!me) return NextResponse.json({ tips: [], now: new Date().toISOString() });
  const after = new URL(req.url).searchParams.get("after");
  // L'heure est passée telle quelle (avec ses microsecondes) : la convertir en Date la tronquait à la milliseconde,
  // et le dernier tip vu repassait « après » cette heure à chaque fois (notification répétée sans fin)
  const since = after && /^\d{4}-\d{2}-\d{2}[ T][\d:.]+(Z|[+-]\d{2}(:?\d{2})?)?$/.test(after)
    ? after : new Date(Date.now() - 60_000).toISOString();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  type Row = { sender: string; amount: number; created_at: string; token: "WARREN" | "AURA" };
  const read = async (table: string, token: Row["token"]): Promise<Row[]> => {
    const { data } = await db.from(table).select("sender, amount, created_at").eq("recipient", me).gt("created_at", since).order("created_at", { ascending: true }).limit(10);
    return ((data ?? []) as Omit<Row, "token">[]).map((r) => ({ ...r, token }));
  };
  // Les 10 plus anciens des deux tokens ensemble : la suite est lue au passage suivant, rien n'est sauté
  const rows = (await Promise.all([read("warren_tips", "WARREN"), read("aura_tips", "AURA")])).flat()
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)).slice(0, 10);
  const profiles = rows.length ? await getProfiles(db, [...new Set(rows.map((r) => r.sender))]).catch(() => new Map()) : new Map();
  return NextResponse.json({
    tips: rows.map((r) => ({ amount: Number(r.amount), token: r.token, at: r.created_at, from: profiles.get(r.sender)?.name ?? `${r.sender.slice(0, 4)}…${r.sender.slice(-4)}` })),
    now: rows.length ? rows[rows.length - 1].created_at : new Date().toISOString(),
  }, { headers: { "Cache-Control": "no-store" } });
}
