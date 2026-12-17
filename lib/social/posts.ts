/**
 * Helpers serveur du fil social : types, lecture enrichie (auteur, likes, token, états du viewer).
 */
import { getProfiles } from "@/lib/profiles";
import type { FeaturedToken } from "@/lib/social/featured-token";

export const MAX_BODY = 2000;
export const MAX_IMAGES = 8;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const TICKER_RE = /\$([A-Za-z][A-Za-z0-9]{1,15})/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FeedPost = {
  id: string;
  author: string;
  author_name: string | null;
  author_avatar: string | null;
  author_octo: number;
  /** Animation de profil de l'auteur (contour animé autour de l'avatar) */
  author_frame?: import("@/lib/profile-cosmetics").FrameId | null;
  /** L'auteur est dans le top 5 des gains sur OM : couronne sur son avatar */
  author_crown?: boolean;
  author_anim?: string | null;
  author_border?: string | null;
  author_token: FeaturedToken | null;
  body: string;
  images: string[];
  ticker: string | null;
  token: { id: string; name: string; ticker: string; logo_url: string | null } | null;
  like_count: number;
  reply_count: number;
  view_count: number;
  created_at: string;
  liked_by_me: boolean;
  /** Enregistré dans mes signets */
  bookmarked_by_me?: boolean;
  liker_avatars: string[];
  /** Total d'OMERO reçus en tips */
  tip_total: number;
  /** Le viewer a déjà envoyé un tip sur ce post */
  tipped_by_me: boolean;
  /** Photos des 3 plus gros tippeurs */
  tipper_avatars: string[];
  /** Total de $WARREN reçus en tips sur ce post */
  warren_total?: number;
  /** Le viewer a déjà envoyé des $WARREN sur ce post */
  warren_by_me?: boolean;
  /** Réponse la plus suivie (likes et réponses), montrée sous le post dans le fil comme sur X */
  top_reply?: { id: string; author: string; author_octo?: number; name: string | null; username?: string | null; avatar: string | null; flair?: import("@/components/profile/flair-avatar").Flair | null; body: string; like_count: number; reply_count: number; view_count?: number; liked_by_me?: boolean; warren_total?: number; warren_by_me?: boolean; created_at: string } | null;
  /** Présent quand le post est un article long (le texte complet est sur /article/:id) */
  article: { title: string; cover_url: string | null; read_minutes: number } | null;
  /** « Chill ton sac » : token montré par l'auteur (achat / vente depuis le post) */
  bag?: { mint: string; symbol: string; name: string; logo: string | null; chain?: string | null } | null;
  mine: boolean;
  following_author: boolean;
  /** @username (minuscules) → wallet */
  mentions: Record<string, string>;
  market: SharedMarket | null;
  repost_count: number;
  reposted_by_me: boolean;
  /** Clé unique dans le fil (un même post peut apparaître une fois en direct et une fois en repost) */
  feed_key: string;
  /** Présent quand cette entrée du fil est un repost : qui a republié */
  reposted_by: { wallet: string; name: string | null; octo?: number } | null;
  /** Post cité (citation) */
  quoted: QuotedPost | null;
  /** Communauté où le post a été publié */
  community?: { slug: string; name: string; logo_src: string | null } | null;
  /** Épinglé en tête de la page de sa communauté */
  pinned?: boolean;
};

export type QuotedPost = {
  id: string; author: string; author_name: string | null; author_username?: string | null; author_avatar: string | null; author_octo?: number;
  body: string; images: string[]; created_at: string;
};

/** Logo de l'actif d'un marché Up/Down (fichiers du site) */
const UPDOWN_LOGO: Record<string, string> = { BTC: "/bitcoin.png", ETH: "/ethereum.png", SOL: "/solana.png", BNB: "/bnb.png", PEPE: "/pepe.png", DOGE: "/doge.png" };

/** Durée d'une manche en heures, minutes, secondes : 240 → « 4h 00min 00s » */
function hms(min: number): string {
  const t = Math.max(0, Math.round((Number.isFinite(min) ? min : 0) * 60));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${h}h ${String(m).padStart(2, "0")}min ${String(s).padStart(2, "0")}s`;
}

export type SharedMarket = {
  kind: "pool" | "prediction" | "updown";
  title: string;
  image: string | null;
  href: string;
  options: string[];
  pool: string | null;
  closes_at: string | null;
  status: string;
  /** Marché sur le prix d'une crypto : ticker et objectif */
  price_ticker?: string | null;
  price_target?: number | null;
  /** Identifiants des options (boutons Oui / Non) */
  option_ids?: string[];
  /** Pool lié à un match : clé du match pour afficher le score en direct */
  match_key?: string | null;
};

type Row = {
  id: string; author: string; body: string; images: string[] | null; ticker: string | null; token_id: string | null;
  mentions?: Record<string, string> | null; market_kind?: "pool" | "prediction" | "updown" | null; market_id?: string | null;
  like_count: number; reply_count: number; view_count: number; created_at: string;
  repost_of?: string | null; quote_of?: string | null; repost_count?: number | null;
};

/** Ajoute auteur, token, likes du viewer et derniers likers (photos) à des lignes `posts`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function enrichPosts(admin: any, rowsIn: Row[], viewer: string | null): Promise<FeedPost[]> {
  if (rowsIn.length === 0) return [];
  // Reposts : on affiche le post d'origine, avec « X a republié » au-dessus
  const origIds = [...new Set(rowsIn.map((r) => r.repost_of).filter(Boolean))] as string[];
  const quoteIds = [...new Set(rowsIn.map((r) => r.quote_of).filter(Boolean))] as string[];
  const [origRes, quotedRes] = await Promise.all([
    origIds.length ? admin.from("posts").select(POST_COLUMNS).in("id", origIds).eq("hidden", false) : Promise.resolve({ data: [] }),
    quoteIds.length ? admin.from("posts").select("id, author, body, images, created_at").in("id", quoteIds).eq("hidden", false) : Promise.resolve({ data: [] }),
  ]);
  const originals = new Map<string, Row>(((origRes.data ?? []) as Row[]).map((r) => [r.id, r]));
  const quotedRows = (quotedRes.data ?? []) as { id: string; author: string; body: string; images: string[] | null; created_at: string }[];
  const entries = rowsIn
    .map((r) => (r.repost_of ? { row: originals.get(r.repost_of), by: r } : { row: r, by: null }))
    .filter((e): e is { row: Row; by: Row | null } => !!e.row);
  const rows = entries.map((e) => e.row);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const tokenIds = [...new Set(rows.map((r) => r.token_id).filter(Boolean))] as string[];

  const [profiles, tokensRes, mineLikes, recentLikes, followsRes, myReposts] = await Promise.all([
    getProfiles(admin, [...rows.map((r) => r.author), ...entries.filter((e) => e.by).map((e) => e.by!.author), ...quotedRows.map((q) => q.author)]),
    tokenIds.length
      ? admin.from("launchpad_tokens").select("id, name, ticker, logo_url").in("id", tokenIds)
      : Promise.resolve({ data: [] }),
    viewer
      ? admin.from("post_likes").select("post_id").eq("wallet", viewer).in("post_id", ids)
      : Promise.resolve({ data: [] }),
    admin.from("post_likes").select("post_id, wallet").in("post_id", ids).order("created_at", { ascending: false }).limit(ids.length * 6),
    viewer
      ? admin.from("follows").select("following").eq("follower", viewer).in("following", [...new Set(rows.map((r) => r.author))])
      : Promise.resolve({ data: [] }),
    viewer
      ? admin.from("posts").select("repost_of").eq("author", viewer).in("repost_of", ids)
      : Promise.resolve({ data: [] }),
  ]);
  // Signets du lecteur (table de 20270126 ; absente avant la migration : rien n'est marqué)
  const bookmarked = new Set<string>();
  if (viewer) {
    const { data: bm } = await admin.from("post_bookmarks").select("post_id").eq("wallet", viewer).in("post_id", ids).then((x: unknown) => x, () => ({ data: [] }));
    for (const b of (bm ?? []) as { post_id: string }[]) bookmarked.add(b.post_id);
  }
  const repostedSet = new Set(((myReposts.data ?? []) as { repost_of: string }[]).map((x) => x.repost_of));
  const quoted = new Map<string, QuotedPost>(quotedRows.map((q) => {
    const qp = profiles.get(q.author);
    return [q.id, { id: q.id, author: q.author, author_name: qp?.name ?? null, author_username: qp?.username ?? null, author_avatar: qp?.avatar_src ?? null, author_octo: qp?.octo ?? 0, body: q.body, images: q.images ?? [], created_at: q.created_at }];
  }));
  const followed = new Set(((followsRes.data ?? []) as { following: string }[]).map((f) => f.following));

  const tokens = new Map<string, FeedPost["token"]>(
    ((tokensRes.data ?? []) as NonNullable<FeedPost["token"]>[]).map((t) => [t.id, t]),
  );
  const liked = new Set(((mineLikes.data ?? []) as { post_id: string }[]).map((l) => l.post_id));

  const byPost = new Map<string, string[]>();
  for (const l of (recentLikes.data ?? []) as { post_id: string; wallet: string }[]) {
    const arr = byPost.get(l.post_id) ?? [];
    if (arr.length < 3) arr.push(l.wallet);
    byPost.set(l.post_id, arr);
  }
  const [tips, articles, bags, warren] = await Promise.all([loadTipStats(admin, ids, viewer), loadArticles(admin, ids), loadBags(admin, ids), loadWarrenTips(admin, ids, viewer)]);
  const [likerProfiles, markets] = await Promise.all([
    getProfiles(admin, [...byPost.values()].flat()),
    loadMarkets(admin, rows),
  ]);
  const tipperProfiles = await getProfiles(admin, [...tips.top.values()].flat());
  const communities = await loadCommunities(admin, ids);
  const topReplies = await loadTopReplies(admin, rows.filter((r) => (r.reply_count ?? 0) > 0).map((r) => r.id), viewer);

  return entries.map(({ row: r, by }) => {
    const p = profiles.get(r.author);
    return {
      feed_key: by ? `repost:${by.id}` : r.id,
      reposted_by: by ? { wallet: by.author, name: profiles.get(by.author)?.name ?? null, octo: profiles.get(by.author)?.octo ?? 0 } : null,
      quoted: r.quote_of ? quoted.get(r.quote_of) ?? null : null,
      community: communities.get(r.id) ?? null,
      repost_count: r.repost_count ?? 0,
      reposted_by_me: repostedSet.has(r.id),
      id: r.id,
      author: r.author,
      author_name: p?.name ?? null,
      author_avatar: p?.avatar_src ?? null,
      author_octo: p?.octo ?? 0,
      author_frame: p?.frame ?? null,
      author_crown: p?.crown ?? false,
      author_anim: p?.anim ?? null,
      author_border: p?.border ?? null,
      author_token: p?.token ?? null,
      body: r.body,
      images: r.images ?? [],
      ticker: r.ticker,
      token: r.token_id ? tokens.get(r.token_id) ?? null : null,
      like_count: r.like_count,
      reply_count: r.reply_count,
      view_count: r.view_count,
      created_at: r.created_at,
      liked_by_me: liked.has(r.id),
      bookmarked_by_me: bookmarked.has(r.id),
      liker_avatars: (byPost.get(r.id) ?? []).map((w) => likerProfiles.get(w)?.avatar_src ?? "").filter(Boolean),
      tip_total: tips.total.get(r.id) ?? 0,
      tipped_by_me: tips.mine.has(r.id),
      warren_total: warren.total.get(r.id) ?? 0,
      warren_by_me: warren.mine.has(r.id),
      top_reply: topReplies.get(r.id) ?? null,
      tipper_avatars: (tips.top.get(r.id) ?? []).map((w) => tipperProfiles.get(w)?.avatar_src ?? "/omdot-icon.png"),
      article: articles.get(r.id) ?? null,
      bag: bags.get(r.id) ?? null,
      mine: !!viewer && r.author === viewer,
      following_author: followed.has(r.author),
      mentions: r.mentions ?? {},
      market: r.market_id ? markets.get(r.market_id) ?? null : null,
    };
  });
}

/** Réponse qui a reçu le plus d'attention sous chaque post (likes, puis réponses, puis la plus ancienne). Jamais bloquant. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadTopReplies(admin: any, ids: string[], viewer: string | null = null) {
  const map = new Map<string, NonNullable<FeedPost["top_reply"]>>();
  if (!ids.length) return map;
  try {
    const { data, error } = await admin.from("post_replies").select("id, post_id, author, body, like_count, reply_count, created_at").in("post_id", ids).order("created_at", { ascending: true }).limit(1500);
    if (error) return map;
    type R = { id: string; post_id: string; author: string; body: string; like_count: number | null; reply_count: number | null; created_at: string };
    const best = new Map<string, R>();
    const score = (r: R) => (r.like_count ?? 0) * 2 + (r.reply_count ?? 0) * 3;
    for (const r of (data ?? []) as R[]) { const b = best.get(r.post_id); if (!b || score(r) > score(b)) best.set(r.post_id, r); }
    const profiles = await getProfiles(admin, [...new Set([...best.values()].map((r) => r.author))]).catch(() => new Map());
    // Comme sous un post : vues, j'aime du viewer et $WARREN reçus (jamais bloquant, colonnes absentes avant migration)
    const rids = [...best.values()].map((r) => r.id);
    const views = new Map<string, number>(), liked = new Set<string>(), warren = new Map<string, number>(), mine = new Set<string>();
    if (rids.length) {
      const nv = viewer && /^0x[0-9a-fA-F]{40}$/.test(viewer) ? viewer.toLowerCase() : viewer;
      const [v, l, w] = await Promise.all([
        admin.from("post_replies").select("id, view_count").in("id", rids).then((x: unknown) => x, () => ({ data: [] })),
        nv ? admin.from("post_reply_likes").select("reply_id").eq("wallet", nv).in("reply_id", rids).then((x: unknown) => x, () => ({ data: [] })) : { data: [] },
        admin.from("warren_tips").select("reply_id, sender, amount").in("reply_id", rids).then((x: unknown) => x, () => ({ data: [] })),
      ]) as { data: Record<string, unknown>[] | null; error?: unknown }[];
      if (!v.error) for (const x of v.data ?? []) views.set(x.id as string, Number(x.view_count ?? 0));
      if (!l.error) for (const x of l.data ?? []) liked.add(x.reply_id as string);
      if (!w.error) for (const x of w.data ?? []) { const k = x.reply_id as string; warren.set(k, (warren.get(k) ?? 0) + Number(x.amount || 0)); if (viewer && x.sender === viewer) mine.add(k); }
    }
    for (const [pid, r] of best) {
      const p = profiles.get(r.author);
      map.set(pid, { id: r.id, author: r.author, author_octo: p?.octo ?? 0, name: p?.name ?? null, username: p?.username ?? null, avatar: p?.avatar_src ?? null, flair: p ? { frame: p.frame ?? null, anim: p.anim ?? null, crown: !!p.crown, border: p.border ?? null } : null, body: r.body, like_count: r.like_count ?? 0, reply_count: r.reply_count ?? 0, view_count: views.get(r.id) ?? 0, liked_by_me: liked.has(r.id), warren_total: warren.get(r.id) ?? 0, warren_by_me: mine.has(r.id), created_at: r.created_at });
    }
  } catch { /* fil sans réponses */ }
  return map;
}

/** Titre, couverture et durée des articles parmi ces posts. Jamais bloquant (colonnes absentes avant la migration). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadArticles(admin: any, ids: string[]) {
  const map = new Map<string, NonNullable<FeedPost["article"]>>();
  if (ids.length === 0) return map;
  try {
    const { data, error } = await admin.from("posts").select("id, title, cover_url, read_minutes").in("id", ids).eq("kind", "article");
    if (error) return map;
    for (const r of (data ?? []) as { id: string; title: string; cover_url: string | null; read_minutes: number | null }[]) {
      map.set(r.id, { title: r.title, cover_url: r.cover_url, read_minutes: r.read_minutes ?? 1 });
    }
  } catch { /* fil sans articles */ }
  return map;
}

/** Tokens montrés par les posts « Chill ton sac ». Jamais bloquant (colonnes absentes avant la migration). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadBags(admin: any, ids: string[]) {
  const map = new Map<string, NonNullable<FeedPost["bag"]>>();
  if (ids.length === 0) return map;
  try {
    const { data, error } = await admin.from("posts").select("id, bag_mint, bag_symbol, bag_name, bag_logo, bag_chain").in("id", ids).eq("kind", "bag");
    if (error) return map;
    for (const r of (data ?? []) as { id: string; bag_mint: string; bag_symbol: string; bag_name: string | null; bag_logo: string | null; bag_chain: string | null }[]) {
      map.set(r.id, { mint: r.bag_mint, symbol: r.bag_symbol, name: r.bag_name ?? r.bag_symbol, logo: r.bag_logo, chain: r.bag_chain });
    }
  } catch { /* fil sans sacs */ }
  return map;
}

/** Totaux de tips, 3 plus gros tippeurs, et posts déjà tippés par le viewer. Jamais bloquant pour le fil. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/** $WARREN reçus en tips par post (table de la migration 20270113 ; vide tant qu'elle n'existe pas). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadWarrenTips(admin: any, ids: string[], viewer: string | null) {
  const total = new Map<string, number>(), mine = new Set<string>();
  const { data, error } = await admin.from("warren_tips").select("post_id, sender, amount").in("post_id", ids).limit(5000);
  if (error) return { total, mine };
  for (const t of (data ?? []) as { post_id: string; sender: string; amount: number }[]) {
    total.set(t.post_id, (total.get(t.post_id) ?? 0) + Number(t.amount || 0));
    if (viewer && t.sender === viewer) mine.add(t.post_id);
  }
  return { total, mine };
}

async function loadTipStats(admin: any, ids: string[], viewer: string | null) {
  const total = new Map<string, number>();
  const top = new Map<string, string[]>();
  const mine = new Set<string>();
  if (ids.length === 0) return { total, top, mine };
  try {
    const [stats, own] = await Promise.all([
      admin.rpc("post_tip_stats", { p_ids: ids }),
      viewer ? admin.from("post_tips").select("post_id").eq("sender", viewer).in("post_id", ids) : Promise.resolve({ data: [] }),
    ]);
    for (const r of ((stats?.data ?? []) as { post_id: string; sender: string; post_total: number; rnk: number }[]).sort((a, b) => a.rnk - b.rnk)) {
      total.set(r.post_id, Number(r.post_total) || 0);
      const arr = top.get(r.post_id) ?? [];
      if (arr.length < 3) arr.push(r.sender);
      top.set(r.post_id, arr);
    }
    for (const r of (own?.data ?? []) as { post_id: string }[]) mine.add(r.post_id);
  } catch (e) { console.warn("[posts] tip stats unavailable:", e); }
  return { total, top, mine };
}

/** Communauté de chaque post (requête à part : sans effet tant que la migration des communautés n'est pas lancée). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadCommunities(admin: any, ids: string[]): Promise<Map<string, { slug: string; name: string; logo_src: string | null }>> {
  const out = new Map<string, { slug: string; name: string; logo_src: string | null }>();
  if (!ids.length) return out;
  try {
    const { data, error } = await admin.from("posts").select("id, community_id").in("id", ids).not("community_id", "is", null);
    if (error || !data?.length) return out;
    const rows = data as { id: string; community_id: string }[];
    const { data: cs } = await admin.from("communities").select("id, slug, name, logo_src").in("id", [...new Set(rows.map((r) => r.community_id))]).eq("hidden", false);
    const byId = new Map(((cs ?? []) as { id: string; slug: string; name: string; logo_src: string | null }[]).map((c) => [c.id, c]));
    for (const r of rows) { const c = byId.get(r.community_id); if (c) out.set(r.id, { slug: c.slug, name: c.name, logo_src: c.logo_src }); }
  } catch { /* colonne absente avant migration */ }
  return out;
}

export const POST_COLUMNS =
  "id, author, body, images, ticker, token_id, like_count, reply_count, view_count, created_at, mentions, market_kind, market_id, repost_of, quote_of, repost_count";

const fmtPool = (n: number, unit: string) => `${n >= 1000 ? `${(n / 1000).toFixed(1)}k` : Math.round(n)} ${unit}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadMarkets(admin: any, rows: Row[]): Promise<Map<string, SharedMarket>> {
  const out = new Map<string, SharedMarket>();
  const pools = rows.filter((r) => r.market_kind === "pool" && r.market_id).map((r) => r.market_id!) ;
  const preds = rows.filter((r) => r.market_kind === "prediction" && r.market_id).map((r) => r.market_id!);
  const ups = rows.filter((r) => r.market_kind === "updown" && r.market_id).map((r) => r.market_id!);
  const parse = (o: unknown) => (typeof o === "string" ? JSON.parse(o) : o) as { id: string; label?: string; name?: string }[] | null;
  try {
    const [p, q] = await Promise.all([
      pools.length ? admin.from("mutuel_markets").select("id, slug, title, cover_image_src, options, status, bet_token, total_pool_usdc, total_pool_clt, betting_closes_at, match_key").in("id", pools) : { data: [] },
      preds.length ? admin.from("prediction_markets").select("id, slug, title, single_image_src, left_competitor_image_src, options, is_resolved, is_active, event_start_at, price_ticker, price_target").in("id", preds) : { data: [] },
    ]);
    if (ups.length) {
      const { data: u } = await admin.from("updown_markets").select("id, symbol, duration_min, status, resolve_at").in("id", ups);
      for (const m of (u ?? []) as Record<string, unknown>[]) {
        const sym = String(m.symbol ?? "").replace("USDT", "");
        out.set(String(m.id), {
          kind: "updown", title: `${sym} Up or Down · ${hms(Number(m.duration_min))}`, image: UPDOWN_LOGO[sym] ?? null, href: `/updown/${m.id}`,
          options: ["Up", "Down"], option_ids: ["up", "down"], pool: null,
          // Prix en temps réel de l'actif (carte LivePrice)
          price_ticker: sym || null,
          closes_at: (m.resolve_at as string) ?? null, status: m.status === "open" && new Date(String(m.resolve_at)).getTime() > Date.now() ? "active" : "closed",
        });
      }
    }
    for (const m of (p.data ?? []) as Record<string, unknown>[]) {
      const opts = parse(m.options) ?? [];
      const clt = m.bet_token === "clawdtrust";
      out.set(String(m.id), {
        kind: "pool", title: String(m.title), image: (m.cover_image_src as string) ?? null, href: `/pools/${m.slug ?? m.id}`,
        options: opts.slice(0, 8).map((o) => o.label ?? o.name ?? o.id),
        pool: fmtPool(Number(clt ? m.total_pool_clt : m.total_pool_usdc) || 0, clt ? "CLT" : "USDC"),
        closes_at: (m.betting_closes_at as string) ?? null, status: String(m.status),
        option_ids: opts.slice(0, 8).map((o) => o.id),
        match_key: (m.match_key as string) ?? null,
      });
    }
    for (const m of (q.data ?? []) as Record<string, unknown>[]) {
      const opts = parse(m.options) ?? [];
      out.set(String(m.id), {
        kind: "prediction", title: String(m.title), image: ((m.single_image_src ?? m.left_competitor_image_src) as string) ?? null, href: `/prediction/${m.slug ?? m.id}`,
        options: opts.slice(0, 8).map((o) => o.label ?? o.name ?? o.id), pool: null,
        closes_at: (m.event_start_at as string) ?? null, status: m.is_resolved ? "resolved" : m.is_active ? "active" : "closed",
        price_ticker: (m.price_ticker as string) ?? null, price_target: m.price_target != null ? Number(m.price_target) : null,
        option_ids: opts.slice(0, 8).map((o) => o.id),
      });
    }
  } catch { /* marché introuvable : pas de carte */ }
  return out;
}

/** Aperçu d'un marché à partir d'un lien collé (slug ou uuid) : même carte que dans le post publié. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function previewMarket(admin: any, ref: { kind: "pool" | "prediction" | "updown"; key: string }): Promise<SharedMarket | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref.key);
  const { data: m } = await admin.from(ref.kind === "pool" ? "mutuel_markets" : ref.kind === "updown" ? "updown_markets" : "prediction_markets").select("id").eq(isUuid || ref.kind === "updown" ? "id" : "slug", ref.key).maybeSingle();
  if (!m) return null;
  const map = await loadMarkets(admin, [{ market_kind: ref.kind, market_id: m.id } as Row]);
  return map.get(String(m.id)) ?? null;
}

/** Normalise une adresse : EVM en minuscules, Solana inchangée. */
export function normWallet(w: string): string {
  return /^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w;
}

/** GIF choisi dans GIPHY : seules les adresses de GIPHY sont acceptées (posts et réponses) */
/** GIF ou sticker accepté : GIPHY, ou un sticker OM servi par le site (/stickers/omero/…) */
export const GIPHY_RE = /^(https:\/\/media\d*\.giphy\.com\/media\/[A-Za-z0-9/._-]{4,200}\.(gif|webp)|\/stickers\/omero\/[a-z0-9-]{2,30}\.webp|\/api\/stickers\/[0-9a-f-]{36}\/img)$/;
