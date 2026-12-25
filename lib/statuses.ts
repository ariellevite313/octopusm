/** Statuts (24 h) : constantes et regroupement par compte, sans dépendance serveur (testable). */
export const STATUS_BGS = ["#111111", "#ff6a00", "#0a84ff", "#7c3aed", "#16a34a", "#e11d48", "#a16207"] as const;
export const STATUS_MAX_BODY = 300;
export const STATUS_MAX_BYTES = 5 * 1024 * 1024;

export type StatusItem = { id: string; kind: "image" | "text"; media_url: string | null; body: string; bg: string | null; created_at: string; seen: boolean };
export type StatusGroup = { wallet: string; name: string | null; username: string | null; avatar: string | null; items: StatusItem[]; unseen: boolean; latest: string };

type Row = { id: string; wallet: string; kind: "image" | "text"; media_url: string | null; body: string; bg: string | null; created_at: string };

/** Un groupe par compte (statuts du plus ancien au plus récent) ; ordre : moi, les comptes officiels, puis non vus des comptes suivis, autres non vus, puis vus. */
export function groupStatuses(rows: Row[], opts: { me: string | null; following: Set<string>; seen: Set<string>; official?: ReadonlySet<string>; profile: (w: string) => { name: string | null; username: string | null; avatar: string | null } }): StatusGroup[] {
  const by = new Map<string, Row[]>();
  for (const r of rows) { const l = by.get(r.wallet) ?? []; l.push(r); by.set(r.wallet, l); }
  const groups: StatusGroup[] = [...by.entries()].map(([wallet, list]) => {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const items = list.map((r) => ({ id: r.id, kind: r.kind, media_url: r.media_url, body: r.body, bg: r.bg, created_at: r.created_at, seen: wallet === opts.me || opts.seen.has(r.id) }));
    return { wallet, ...opts.profile(wallet), items, unseen: items.some((i) => !i.seen), latest: list[list.length - 1].created_at };
  });
  const rank = (g: StatusGroup) => (g.wallet === opts.me ? 0 : opts.official?.has(g.wallet) ? (g.unseen ? 0.4 : 0.6) : g.unseen ? (opts.following.has(g.wallet) ? 1 : 2) : 3);
  return groups.sort((a, b) => rank(a) - rank(b) || b.latest.localeCompare(a.latest));
}
