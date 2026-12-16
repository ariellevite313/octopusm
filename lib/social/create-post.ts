/**
 * Création d'un post (utilisée par la route /api/posts et par l'outil MCP create_post).
 * Valide le contenu, applique la limite horaire, détecte le $TICKER et envoie les images.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/social/notify";
import { moderateImage, moderateText, sniffImage } from "@/lib/moderation";
import { dangerousLinkIn } from "@/lib/link-safety-server";
import { imageComplete, INCOMPLETE_IMAGE } from "@/lib/image-check";
import { extractMarketRef, extractMentions, extractTags } from "@/lib/social/rich";
import { enrichPosts, POST_COLUMNS, MAX_BODY, MAX_IMAGES, MAX_IMAGE_BYTES, IMAGE_TYPES, TICKER_RE, GIPHY_RE } from "@/lib/social/posts";

export type PostFile = { type: string; size: number; bytes: () => Promise<ArrayBuffer> };
type Result = { status: number; data: Record<string, unknown> };

const TICKER_ALIASES: Record<string, string> = { CLAWDTRUST: "CLT" };

export async function createPost(wallet: string, bodyIn: string, files: PostFile[], opts: { quoteOf?: string | null; community?: string | null; gif?: string | null } = {}): Promise<Result> {
  const body = bodyIn.trim();
  const err = (status: number, error: string): Result => ({ status, data: { error } });

  if (body.length > MAX_BODY) return err(400, `Max ${MAX_BODY} characters`);
  // GIF choisi dans GIPHY : publié comme une image (son adresse GIPHY), compte dans la limite d'images
  const gif = (opts.gif ?? "").trim();
  if (gif && !GIPHY_RE.test(gif)) return err(400, "Invalid GIF");
  if (files.length + (gif ? 1 : 0) > MAX_IMAGES) return err(400, `Max ${MAX_IMAGES} images`);
  if (!body && files.length === 0 && !gif) return err(400, "Empty post");
  for (const f of files) {
    if (!IMAGE_TYPES.includes(f.type)) return err(400, "Images only (JPG, PNG, WEBP, GIF). No video.");
    if (f.size > MAX_IMAGE_BYTES) return err(400, "Image too large (max 5 MB)");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  // Limite : 10 publications par heure et par wallet
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from("posts").select("id", { count: "exact", head: true }).eq("author", wallet).is("repost_of", null).gte("created_at", since);
  if ((count ?? 0) >= 10) return err(429, "Too many posts, try again later");

  const { data: w } = await admin.from("wallets").select("address").eq("address", wallet).maybeSingle();
  if (!w) return err(403, "Wallet not registered");

  // Token mentionné ($TICKER) : seulement s'il existe sur la plateforme
  let ticker: string | null = null;
  let tokenId: string | null = null;
  const m = body.match(TICKER_RE);
  if (m) {
    // Noms courants d'un token dont le ticker est différent (ex. $CLAWDTRUST → CLT)
    const sym = TICKER_ALIASES[m[1].toUpperCase()] ?? m[1];
    const { data: t } = await admin.from("launchpad_tokens").select("id, ticker").ilike("ticker", sym).in("status", ["active", "graduating", "graduated"]).maybeSingle();
    if (t) { ticker = t.ticker; tokenId = t.id; }
    // Lien de partage vers un token précis (Terminal) : si ce n'est pas le token OM du même ticker, on ne l'y rattache pas
    const link = body.match(/omdot\.fun\/(?:share\/token\/|terminal\?(?:chain=[a-z]+&)?mint=)([1-9A-HJ-NP-Za-km-z]{32,44}|0x[0-9a-fA-F]{40})/);
    if (link && tokenId) {
      const { data: own } = await admin.from("launchpad_tokens").select("mint_address").eq("id", tokenId).maybeSingle();
      if ((own?.mint_address ?? "").toLowerCase() !== link[1].toLowerCase()) { ticker = null; tokenId = null; }
    }
  }

  // #hashtags, @mentions (comptes existants uniquement), marché OMdotfun partagé par lien
  const tags = extractTags(body);
  const mentions: Record<string, string> = {};
  const names = extractMentions(body);
  if (names.length) {
    const { data: ws } = await admin.from("wallets").select("address, username").or(names.map((n) => `username.ilike.${n}`).join(",")); // insensible à la casse (noms limités à A-Z, 0-9, _)
    for (const w of (ws ?? []) as { address: string; username: string }[]) {
      const hit = names.find((n) => n.toLowerCase() === w.username.toLowerCase());
      if (hit) mentions[hit.toLowerCase()] = w.address;
    }
  }
  let market_kind: "pool" | "prediction" | "updown" | null = null;
  let market_id: string | null = null;
  const ref = extractMarketRef(body);
  if (ref) {
    const table = ref.kind === "pool" ? "mutuel_markets" : ref.kind === "updown" ? "updown_markets" : "prediction_markets";
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref.key);
    const { data: m } = await admin.from(table).select("id").eq(isUuid || ref.kind === "updown" ? "id" : "slug", ref.key).maybeSingle();
    if (m) { market_kind = ref.kind; market_id = m.id; }
  }

  // Citation : le post cité doit exister ; si c'est un repost, on cite le post d'origine
  let quote_of: string | null = null;
  let quotedAuthor: string | null = null;
  if (opts.quoteOf) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.quoteOf)) return err(400, "Invalid quoted post");
    const { data: q } = await admin.from("posts").select("id, author, repost_of, hidden").eq("id", opts.quoteOf).maybeSingle();
    if (!q || q.hidden) return err(404, "Post not found");
    if (q.repost_of) {
      const { data: o } = await admin.from("posts").select("id, author, hidden").eq("id", q.repost_of).maybeSingle();
      if (!o || o.hidden) return err(404, "Post not found");
      quote_of = o.id; quotedAuthor = o.author;
    } else { quote_of = q.id; quotedAuthor = q.author; }
  }

  // Communauté : il faut en être membre actif
  let community_id: string | null = null;
  if (opts.community) {
    const slug = String(opts.community).toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(slug)) return err(400, "Invalid community");
    const { data: c } = await admin.from("communities").select("id").eq("slug", slug).eq("hidden", false).maybeSingle();
    if (!c) return err(404, "Community not found");
    const { data: m } = await admin.from("community_members").select("status").eq("community_id", c.id).eq("wallet", wallet).maybeSingle();
    if (!m || m.status !== "active") return err(403, "Join the community to post in it");
    community_id = c.id;
  }

  // Contrôle du texte, puis des images (octets réels, type réel)
  if ((await moderateText(body)) === "blocked") return err(400, "This post goes against our rules");
  // Lien dangereux (imitation, arnaque connue…) : refusé
  if (await dangerousLinkIn(body)) return err(400, "Omero blocked a dangerous link in your message.");
  let allChecked = files.length > 0;
  const urls: string[] = [];
  for (const f of files) {
    const bytes = await f.bytes();
    const real = sniffImage(new Uint8Array(bytes));
    if (!real) return err(400, "This file is not a valid image (JPG, PNG, WEBP, GIF)");
    if (!(await imageComplete(bytes))) return err(400, INCOMPLETE_IMAGE);
    const verdict = await moderateImage(bytes, real);
    if (verdict === "blocked") return err(400, "This image goes against our rules");
    if (verdict !== "ok") allChecked = false;
    const ext = real.split("/")[1].replace("jpeg", "jpg");
    const path = `${wallet}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await admin.storage.from("post-images").upload(path, bytes, { contentType: real });
    if (upErr) return err(500, upErr.message);
    urls.push(admin.storage.from("post-images").getPublicUrl(path).data.publicUrl);
  }

  if (gif) urls.push(gif);
  const { data: row, error } = await admin.from("posts").insert({ author: wallet, body, images: urls, ticker, token_id: tokenId, tags, mentions, market_kind, market_id, quote_of, ...(community_id ? { community_id } : {}), images_checked: files.length === 0 || allChecked }).select(POST_COLUMNS).single();
  if (error) return err(500, error.message);
  await notify(Object.values(mentions).map((w) => ({ wallet: w, kind: "mention" as const, actor: wallet, postId: row.id })));
  // Post d'Omero : une annonce pour tous les utilisateurs (une ligne, pas une par utilisateur)
  const omero = (process.env.OMERO_WALLETS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!quote_of && omero.includes(wallet.toLowerCase())) {
    await admin.from("announcements").insert({ series: "omero-post", key: row.id, template: "omero_post", vars: { excerpt: body.slice(0, 140) }, href: `/post/${row.id}` }).then(() => {}, (e: unknown) => console.error("[omero-announce]", e));
  }
  if (quote_of && quotedAuthor) {
    await recountReposts(admin, quote_of);
    await notify([{ wallet: quotedAuthor, kind: "quote", actor: wallet, postId: row.id }]);
  }
  const [post] = await enrichPosts(admin, [row], wallet);
  return { status: 201, data: { post } };
}

/** Recalcule le compteur « reposts + citations » d'un post. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function recountReposts(admin: any, postId: string): Promise<number> {
  const [a, b] = await Promise.all([
    admin.from("posts").select("id", { count: "exact", head: true }).eq("repost_of", postId),
    admin.from("posts").select("id", { count: "exact", head: true }).eq("quote_of", postId).eq("hidden", false),
  ]);
  const n = (a.count ?? 0) + (b.count ?? 0);
  await admin.from("posts").update({ repost_count: n }).eq("id", postId);
  return n;
}
