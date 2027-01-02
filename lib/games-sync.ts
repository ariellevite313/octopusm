/**
 * Jeux de Sefaco en temps réel : Sefaco publie sa liste, OM la relit et ajoute, met à jour ou cache les jeux.
 * Un jeu modifié dans Admin > Games appartient à l'admin : la liste de Sefaco ne le touche plus.
 */
import { checkGame, gameUrl, isGameId, type Game, type GameInput } from "@/lib/games";
import { rateHit } from "@/lib/rate-limit";

export const FEED = "https://sefaco.xyz/jeux.json";
export const SYNC_MS = 20_000;
const MAX_GAMES = 50, MAX_BYTES = 100_000;

export type FeedGame = GameInput & { id: string };
type Row = Pick<Game, "id" | "name" | "description" | "category" | "image" | "url" | "status" | "pos"> & { source?: string };
export type SyncPlan = { add: (FeedGame & { pos: number })[]; update: FeedGame[]; hide: string[] };

/** Lit la liste de Sefaco. null si elle est illisible : dans ce cas on ne change rien. */
export function readFeed(json: unknown): FeedGame[] | null {
  const list = (json as { games?: unknown } | null)?.games;
  if (!Array.isArray(list) || !list.length || list.length > MAX_GAMES) return null;
  const seen = new Set<string>();
  return list.flatMap((x: Record<string, unknown>) => {
    if (!x || typeof x !== "object" || !isGameId(x.id) || seen.has(x.id)) return [];
    // Images : seulement celles de Sefaco
    const c = checkGame({ name: x.name, description: x.description, category: x.category, image: gameUrl(x.image), url: x.url, place: "main", status: x.status === "soon" ? "soon" : "live" });
    if ("error" in c) return [];
    seen.add(x.id);
    return [{ id: x.id, ...c.game }];
  });
}

/** Ce qu'il faut changer. Pur et testé. */
export function planSync(feed: FeedGame[], rows: Row[]): SyncPlan {
  const plan: SyncPlan = { add: [], update: [], hide: [] };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const urls = new Set(rows.filter((r) => r.source !== "sefaco" && r.url).map((r) => gameUrl(r.url)));
  let pos = Math.min(0, ...rows.map((r) => r.pos));
  for (const g of feed) {
    const r = byId.get(g.id);
    if (r) {
      if (r.source === "sefaco" && (["name", "description", "category", "image", "url", "status"] as const).some((k) => r[k] !== g[k])) plan.update.push(g);
    } else if (!g.url || !urls.has(g.url)) plan.add.push({ ...g, pos: --pos }); // le même jeu déjà ajouté à la main n'est pas doublé
  }
  const inFeed = new Set(feed.map((g) => g.id));
  if (feed.length) plan.hide = rows.filter((r) => r.source === "sefaco" && r.status !== "hidden" && !inFeed.has(r.id)).map((r) => r.id);
  return plan;
}

async function fetchFeed(): Promise<FeedGame[] | null> {
  const r = await fetch(FEED, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3_000), headers: { Accept: "application/json" } });
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
  const text = await r.text();
  return text.length > MAX_BYTES ? null : readFeed(JSON.parse(text));
}

/** Au plus une lecture toutes les 20 secondes, tous visiteurs confondus. Ne lève jamais d'erreur : Sefaco en panne ne casse pas la page. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncGames(db: any): Promise<void> {
  try {
    if (!(await rateHit("games-sync", 1, SYNC_MS))) return;
    const feed = await fetchFeed();
    if (!feed?.length) return;
    const { data, error } = await db.from("games").select("id, name, description, category, image, url, status, pos, source").limit(500);
    if (error) return;
    const plan = planSync(feed, data ?? []), now = new Date().toISOString();
    if (plan.add.length) await db.from("games").upsert(plan.add.map((g) => ({ ...g, source: "sefaco" })), { onConflict: "id", ignoreDuplicates: true });
    for (const { id, name, description, category, image, url, status } of plan.update) await db.from("games").update({ name, description, category, image, url, status, updated_at: now }).eq("id", id).eq("source", "sefaco");
    if (plan.hide.length) await db.from("games").update({ status: "hidden", updated_at: now }).in("id", plan.hide).eq("source", "sefaco");
  } catch (e) { console.error("[games-sync]", e instanceof Error ? e.message : e); }
}
