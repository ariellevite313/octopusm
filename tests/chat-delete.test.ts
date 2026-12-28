import { beforeEach, describe, expect, it, vi } from "vitest";
import { canDelete, deleteForEveryone, listText, storedFile } from "@/lib/chat-delete";

type Row = Record<string, unknown>;
const T: Record<string, Row[]> = {};
const removed: string[] = [];
/** Petite base en mémoire : filtre, trie, modifie et supprime comme Supabase */
function db() {
  return {
    storage: { from: (b: string) => ({ remove: async (p: string[]) => { removed.push(...p.map((x) => `${b}/${x}`)); return { error: null }; } }) },
    from(table: string) {
      let op = "select", patch: Row = {}, one = false; const f: ((r: Row) => boolean)[] = []; let sort: string | null = null;
      const q: Record<string, unknown> = {
        select: () => q, delete: () => { op = "delete"; return q; }, update: (p: Row) => { op = "update"; patch = p; return q; },
        eq: (k: string, v: unknown) => { f.push((r) => r[k] === v); return q; }, not: (k: string) => { f.push((r) => !String(r[k]).startsWith("sys:")); return q; },
        order: (k: string) => { sort = k; return q; }, limit: () => q, maybeSingle: () => { one = true; return q; },
        then: (res: (v: unknown) => void) => {
          const hit = (T[table] ?? []).filter((r) => f.every((x) => x(r)));
          if (op === "delete") T[table] = T[table].filter((r) => !hit.includes(r));
          if (op === "update") hit.forEach((r) => Object.assign(r, patch));
          if (sort) hit.sort((a, b) => String(b[sort!]).localeCompare(String(a[sort!])));
          res({ data: one ? hit[0] ?? null : hit, error: null });
        },
      };
      return q;
    },
  };
}
let me = "alice";
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db() }));
vi.mock("@/lib/social/session", () => ({ requireWallet: async () => ({ wallet: me }), currentAgentWallet: () => null }));
vi.mock("@/lib/limit", () => ({ limited: async () => null }));
const chatRoute = await import("../app/api/chats/[id]/route");
const dmRoute = await import("../app/api/messages/[wallet]/route");

const C = "11111111-1111-4111-8111-111111111111", C2 = "11111111-1111-4111-8111-111111111112";
const m = (n: number) => `22222222-2222-4222-8222-22222222222${n}`;
const A = "A".repeat(40), B = "B".repeat(40);
const del = async (wallet: string, id: string, chat = C) => { me = wallet; return (await chatRoute.POST(new Request("http://x", { method: "POST", body: JSON.stringify({ action: "delete", messageId: id }) }), { params: Promise.resolve({ id: chat }) })).status; };
const dmDel = async (wallet: string, other: string, id: string) => { me = wallet; return (await dmRoute.DELETE(new Request(`http://x/?id=${id}`), { params: Promise.resolve({ wallet: other }) })).status; };

beforeEach(() => {
  removed.length = 0;
  T.chats = [{ id: C, kind: "group", pinned_id: m(2), last_text: "two" }, { id: C2, kind: "group", pinned_id: null }];
  T.chat_members = [["owner", "owner"], ["admin", "admin"], ["alice", "member"], ["bob", "member"]].map(([wallet, role]) => ({ chat_id: C, wallet, role }));
  T.chat_members.push({ chat_id: C2, wallet: "alice", role: "owner" });
  T.chat_messages = [{ id: m(1), chat_id: C, sender: "alice", body: "one", created_at: "2026-01-01" }, { id: m(2), chat_id: C, sender: "bob", body: "two", created_at: "2026-01-02" }, { id: m(3), chat_id: C, sender: "bob", body: "sys:joined", created_at: "2026-01-03" }];
  T.dm_conversations = [{ id: "d", a: A, b: B, last_text: "b" }];
  T.dm_messages = [{ id: m(5), conversation_id: "d", sender: A, body: "a", created_at: "1" }, { id: m(6), conversation_id: "d", sender: B, body: "b", created_at: "2" }];
});

describe("supprimer un message pour tout le monde", () => {
  it("groupe : l'auteur retire le sien, pas celui d'un autre", async () => {
    expect(await del("alice", m(2))).toBe(403);
    expect(await del("stranger", m(1))).toBe(403);
    expect(T.chat_messages).toHaveLength(3);
    expect(await del("alice", m(1))).toBe(200);
    expect(T.chat_messages.map((x) => x.id)).not.toContain(m(1));
  });
  it("un admin retire le message d'un membre : épingle retirée, aperçu remis au message d'avant", async () => {
    expect(await del("admin", m(2))).toBe(200);
    expect(T.chats[0]).toMatchObject({ pinned_id: null, last_text: "one", last_sender: "alice" });
  });
  it("être admin ailleurs ne donne aucun droit ici", async () => {
    await del("alice", m(2), C2);
    expect(T.chat_messages).toHaveLength(3);
  });
  it("message privé : seulement les miens", async () => {
    expect(await dmDel(A, B, m(6))).toBe(403);
    expect(await dmDel(B, A, m(6))).toBe(200);
    expect(T.dm_messages).toHaveLength(1);
    expect(T.dm_conversations[0].last_text).toBe("a");
  });
  it("le fichier est effacé aussi, jamais celui d'une autre personne", async () => {
    const body = `file:${JSON.stringify({ url: `https://x.supabase.co/storage/v1/object/public/chat-files/bob/${m(1)}/a.pdf`, name: "a.pdf", size: 10 })}`;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    expect(storedFile(body, "alice")).toBeNull();
    await deleteForEveryone(db(), "chat", C, { id: m(2), sender: "bob", body });
    expect(removed).toEqual([`chat-files/bob/${m(1)}/a.pdf`]);
    expect(listText(body)).toBe("File: a.pdf");
    expect(canDelete("a", "b", null)).toBe(false);
  });
});
