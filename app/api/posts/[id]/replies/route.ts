/** GET/POST /api/posts/:id/replies */
import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { getProfiles } from "@/lib/profiles";
import { dangerousLinkIn } from "@/lib/link-safety-server";
import { UUID_RE } from "@/lib/social/posts";
import { notify } from "@/lib/social/notify";
import { getWalletAddress } from "@/lib/auth/get-wallet";
import { limited } from "@/lib/limit";
import { moderateImage, moderateText, sniffImage } from "@/lib/moderation";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, GIPHY_RE as GIF_RE } from "@/lib/social/posts";

const MAX_REPLY_IMAGES = 2;

const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  // Post masqué par la modération : ses réponses ne sont plus lisibles non plus
  const { data: host } = await admin.from("posts").select("id").eq("id", id).eq("hidden", false).maybeSingle();
  if (!host) return NextResponse.json({ replies: [] });
  // Avec les médias ; si la migration des images n'est pas encore passée, sans eux
  const cols = "id, author, body, created_at, parent_id, like_count, reply_count";
  const withMedia = await admin.from("post_replies").select(`${cols}, images`).eq("post_id", id).order("created_at", { ascending: true }).limit(300);
  const { data } = withMedia.error ? await admin.from("post_replies").select(cols).eq("post_id", id).order("created_at", { ascending: true }).limit(300) : withMedia;
  type Row = { id: string; author: string; body: string; created_at: string; parent_id: string | null; like_count: number; reply_count: number; images?: string[] | null };
  const rows = (data ?? []) as Row[];
  const profiles = await getProfiles(admin, rows.map((r) => r.author));
  // Réponses likées par le visiteur
  const viewerRaw = await getWalletAddress().catch(() => null);
  let liked = new Set<string>();
  let following = new Set<string>();
  if (viewerRaw && rows.length) {
    const [{ data: l }, { data: f }] = await Promise.all([
      admin.from("post_reply_likes").select("reply_id").eq("wallet", norm(viewerRaw)).in("reply_id", rows.map((r) => r.id)),
      // Auteurs déjà suivis : pas de « + » sur leur photo
      admin.from("follows").select("following").eq("follower", viewerRaw).in("following", [...new Set(rows.map((r) => r.author))]),
    ]);
    liked = new Set(((l ?? []) as { reply_id: string }[]).map((x) => x.reply_id));
    following = new Set(((f ?? []) as { following: string }[]).map((x) => x.following));
  }
  // $WARREN reçus par commentaire (colonne reply_id : migration 20270123 ; sans elle, rien)
  const warren = new Map<string, number>();
  const warrenMine = new Set<string>();
  if (rows.length) {
    const { data: wt, error: we } = await admin.from("warren_tips").select("reply_id, sender, amount").in("reply_id", rows.map((r) => r.id));
    if (!we) for (const t of (wt ?? []) as { reply_id: string; sender: string; amount: number }[]) {
      warren.set(t.reply_id, (warren.get(t.reply_id) ?? 0) + Number(t.amount || 0));
      if (viewerRaw && t.sender === viewerRaw) warrenMine.add(t.reply_id);
    }
  }
  // Vues par commentaire (colonne view_count : migration 20270130 ; sans elle, rien)
  const views = new Map<string, number>();
  if (rows.length) {
    const { data: vw, error: ve } = await admin.from("post_replies").select("id, view_count").in("id", rows.map((r) => r.id));
    if (!ve) for (const v of (vw ?? []) as { id: string; view_count: number | null }[]) views.set(v.id, v.view_count ?? 0);
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  return NextResponse.json({
    replies: rows.map((r) => {
      const parent = r.parent_id ? byId.get(r.parent_id) : undefined;
      return {
        ...r,
        like_count: r.like_count ?? 0,
        reply_count: r.reply_count ?? 0,
        images: r.images ?? [],
        liked_by_me: liked.has(r.id),
        warren_total: warren.get(r.id) ?? 0,
        warren_by_me: warrenMine.has(r.id),
        view_count: views.get(r.id) ?? 0,
        following_author: following.has(r.author),
        mine: !!viewerRaw && norm(viewerRaw) === norm(r.author),
        parent_author: parent?.author ?? null,
        parent_author_name: parent ? profiles.get(parent.author)?.name ?? null : null,
        author_name: profiles.get(r.author)?.name ?? null,
        author_username: profiles.get(r.author)?.username ?? null,
        author_avatar: profiles.get(r.author)?.avatar_src ?? null,
        author_flair: (() => { const p = profiles.get(r.author); return p ? { frame: p.frame ?? null, anim: p.anim ?? null, crown: !!p.crown, border: p.border ?? null } : null; })(),
        author_token: profiles.get(r.author)?.token ?? null,
        author_octo: profiles.get(r.author)?.octo ?? 0,
      };
    }),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "post-reply", 30, 60_000); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // JSON (texte seul) ou formulaire (texte + images ou GIF)
  let body = ""; let parent_id: string | null | undefined; let files: File[] = []; let gif = "";
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Invalid form" }, { status: 400 });
    body = String(form.get("body") ?? "");
    parent_id = (String(form.get("parent_id") ?? "") || null);
    gif = String(form.get("gif") ?? "").trim();
    files = (form.getAll("images") as unknown[]).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && (f as File).size > 0);
  } else {
    const j = (await req.json().catch(() => ({}))) as { body?: string; parent_id?: string };
    body = j.body ?? ""; parent_id = j.parent_id;
  }
  if (parent_id != null && (typeof parent_id !== "string" || !UUID_RE.test(parent_id))) return NextResponse.json({ error: "Invalid parent_id" }, { status: 400 });
  const text = body.trim();
  if (await dangerousLinkIn(text)) return NextResponse.json({ error: "Omero blocked a dangerous link in your message." }, { status: 400 });
  if (gif && !GIF_RE.test(gif)) return NextResponse.json({ error: "Invalid GIF" }, { status: 400 });
  if (files.length + (gif ? 1 : 0) > MAX_REPLY_IMAGES) return NextResponse.json({ error: `Max ${MAX_REPLY_IMAGES} images` }, { status: 400 });
  for (const f of files) {
    if (!IMAGE_TYPES.includes(f.type)) return NextResponse.json({ error: "Images only (JPG, PNG, WEBP, GIF). No video." }, { status: 400 });
    if (f.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "Image too large (max 5 MB)" }, { status: 400 });
  }
  const hasMedia = files.length > 0 || !!gif;
  if ((!text && !hasMedia) || text.length > 1000) return NextResponse.json({ error: "Reply must be 1-1000 characters" }, { status: 400 });
  if (text && (await moderateText(text)) === "blocked") return NextResponse.json({ error: "This post goes against our rules" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count: recent } = await admin.from("post_replies").select("id", { count: "exact", head: true }).eq("author", s.wallet).gte("created_at", since);
  if ((recent ?? 0) >= 8) return NextResponse.json({ error: "Too many replies, slow down" }, { status: 429 });
  const { data: post } = await admin.from("posts").select("id, author").eq("id", id).eq("hidden", false).maybeSingle();
  if (!post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Réponse à une réponse : le parent doit appartenir au même post
  let parent: { id: string; author: string } | null = null;
  if (parent_id) {
    const { data: p } = await admin.from("post_replies").select("id, author").eq("id", parent_id).eq("post_id", id).maybeSingle();
    if (!p) return NextResponse.json({ error: "Reply not found" }, { status: 404 });
    parent = p;
  }
  // Images : vérifiées (vrai type, modération) puis envoyées avec celles des posts
  const urls: string[] = [];
  for (const f of files) {
    const bytes = await f.arrayBuffer();
    const real = sniffImage(new Uint8Array(bytes));
    if (!real) return NextResponse.json({ error: "This file is not a valid image (JPG, PNG, WEBP, GIF)" }, { status: 400 });
    if ((await moderateImage(bytes, real)) === "blocked") return NextResponse.json({ error: "This image goes against our rules" }, { status: 400 });
    const path = `${s.wallet}/replies/${crypto.randomUUID()}.${real.split("/")[1].replace("jpeg", "jpg")}`;
    const { error: upErr } = await admin.storage.from("post-images").upload(path, bytes, { contentType: real });
    if (upErr) return serverError("posts/[id]/replies", upErr);
    urls.push(admin.storage.from("post-images").getPublicUrl(path).data.publicUrl);
  }
  if (gif) urls.push(gif);
  const row: Record<string, unknown> = { post_id: id, author: s.wallet, body: text, parent_id: parent?.id ?? null };
  if (urls.length) row.images = urls;
  const { data: created, error } = await admin.from("post_replies").insert(row).select("id").single();
  if (error) return serverError("posts/[id]/replies", error);
  if (parent) {
    const { count: rc } = await admin.from("post_replies").select("id", { count: "exact", head: true }).eq("parent_id", parent.id);
    await admin.from("post_replies").update({ reply_count: rc ?? 0 }).eq("id", parent.id);
    await notify([{ wallet: parent.author, kind: "reply_reply", actor: s.wallet, postId: id }]);
  }
  if (!parent || norm(parent.author) !== norm(post.author)) await notify([{ wallet: post.author, kind: "reply", actor: s.wallet, postId: id }]);
  const { count } = await admin.from("post_replies").select("id", { count: "exact", head: true }).eq("post_id", id);
  await admin.from("posts").update({ reply_count: count ?? 0 }).eq("id", id);
  return NextResponse.json({ ok: true, id: created?.id ?? null, reply_count: count ?? 0 }, { status: 201 });
}
