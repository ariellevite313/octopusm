/**
 * GET /api/chats/:id/info?tab=members|gifs|links : la fiche d'un groupe ou d'une chaîne, comme Telegram.
 * - members : créateur, puis admins, puis les autres (dernière activité d'abord), avec « vu à ».
 * - gifs    : les GIF et stickers envoyés, du plus récent au plus ancien.
 * - links   : les liens trouvés dans les messages.
 * Un groupe ne montre son contenu qu'à ses membres ; une chaîne cache sa liste d'abonnés aux non-admins.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { currentAgentWallet, requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";
import { myRole, UUID_RE } from "@/lib/chats";
import { GIPHY_RE } from "@/lib/social/posts";

export const dynamic = "force-dynamic";
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const RANK: Record<string, number> = { owner: 0, admin: 1, member: 2 };

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (currentAgentWallet()) return NextResponse.json({ error: "Not available to AI agents" }, { status: 403 });
  const id = (await params).id;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data: chat } = await db.from("chats").select("id, kind, name, description, avatar_url, member_count, owner").eq("id", id).maybeSingle();
  if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const role = await myRole(db, id, s.wallet);
  const isAdmin = role === "owner" || role === "admin";
  const tab = new URL(req.url).searchParams.get("tab") ?? "members";
  const base = { chat, role };
  if (chat.kind === "group" && !role) return NextResponse.json({ ...base, items: [], hidden: true });

  if (tab === "members") {
    if (chat.kind === "channel" && !isAdmin) {
      // Chaîne : seuls les admins sont visibles des abonnés
      const { data } = await db.from("chat_members").select("wallet, role, last_read_at").eq("chat_id", id).in("role", ["owner", "admin"]).limit(50);
      return NextResponse.json({ ...base, items: await people(db, data ?? [], s.wallet) });
    }
    const { data } = await db.from("chat_members").select("wallet, role, last_read_at").eq("chat_id", id).limit(500);
    return NextResponse.json({ ...base, items: await people(db, data ?? [], s.wallet) });
  }

  const { data: rows } = await db.from("chat_messages").select("id, sender, body, created_at").eq("chat_id", id).order("created_at", { ascending: false }).limit(1000);
  const list = (rows ?? []) as { id: string; sender: string; body: string; created_at: string }[];

  if (tab === "gifs") {
    const items = list.filter((m) => m.body.startsWith("gif:") && GIPHY_RE.test(m.body.slice(4))).slice(0, 120).map((m) => ({ id: m.id, url: m.body.slice(4), at: m.created_at }));
    return NextResponse.json({ ...base, items });
  }

  if (tab === "links") {
    const found: { id: string; url: string; host: string; sender: string; at: string }[] = [];
    for (const m of list) {
      if (m.body.startsWith("gif:") || m.body.startsWith("sys:")) continue;
      for (const u of m.body.match(URL_RE) ?? []) {
        try { found.push({ id: `${m.id}-${found.length}`, url: u, host: new URL(u).hostname.replace(/^www\./, ""), sender: m.sender, at: m.created_at }); } catch { /* lien invalide */ }
        if (found.length >= 100) break;
      }
      if (found.length >= 100) break;
    }
    const prof = await getProfiles(db, [...new Set(found.map((f) => f.sender))]);
    return NextResponse.json({ ...base, items: found.map((f) => ({ ...f, name: prof.get(f.sender)?.name ?? null })) });
  }

  return NextResponse.json({ error: "Unknown tab" }, { status: 400 });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function people(db: any, rows: { wallet: string; role: string; last_read_at: string | null }[], me: string) {
  const wallets = rows.map((r) => r.wallet);
  const [prof, { data: seen }] = await Promise.all([
    getProfiles(db, wallets),
    wallets.length ? db.from("wallets").select("address, last_connected_at, latest_activity_at").in("address", wallets) : Promise.resolve({ data: [] }),
  ]);
  // Dernière activité : la plus récente entre la connexion, l'activité sur le site et la dernière lecture du chat
  const seenOf = new Map<string, string | null>();
  for (const w of (seen ?? []) as { address: string; last_connected_at: string | null; latest_activity_at: string | null }[]) {
    seenOf.set(w.address, [w.last_connected_at, w.latest_activity_at].filter(Boolean).sort().pop() ?? null);
  }
  const items = rows.map((r) => {
    const p = prof.get(r.wallet);
    const last = [seenOf.get(r.wallet), r.last_read_at].filter(Boolean).sort().pop() ?? null;
    return { wallet: r.wallet, role: r.role, name: p?.name ?? null, username: p?.username ?? null, avatar: p?.avatar_src ?? null, lastSeen: r.wallet === me ? new Date().toISOString() : last, me: r.wallet === me };
  });
  return items.sort((a, b) => (RANK[a.role] ?? 3) - (RANK[b.role] ?? 3) || String(b.lastSeen ?? "").localeCompare(String(a.lastSeen ?? "")));
}
