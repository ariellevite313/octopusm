/** DELETE /api/posts/:id, suppression par l'auteur (ou un admin). */
import { serverError } from "@/lib/api-error";
import { recountReposts } from "@/lib/social/create-post";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { requireAdminApi } from "@/lib/auth/require-admin";
import { UUID_RE, enrichPosts, normWallet, POST_COLUMNS } from "@/lib/social/posts";
import { getWalletAddress } from "@/lib/auth/get-wallet";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: post } = await admin.from("posts").select("author, images, quote_of").eq("id", id).maybeSingle();
  if (!post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (post.author !== s.wallet) {
    const denied = await requireAdminApi();
    if (denied) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // Supprime aussi les fichiers du stockage
  // Article : couverture et images du texte (colonnes lues à part : absentes avant la migration des articles)
  const extra: string[] = [];
  try {
    const { data: a } = await admin.from("posts").select("cover_url, article_images").eq("id", id).maybeSingle();
    if (a?.cover_url) extra.push(a.cover_url);
    extra.push(...((a?.article_images ?? []) as string[]));
  } catch { /* pas d'article */ }
  const paths = [...((post.images ?? []) as string[]), ...extra].map((u) => u.split("/post-images/")[1]).filter(Boolean)
    // Seulement les fichiers de l'auteur : un article peut citer l'image (ou le sticker) d'un autre, qu'on ne doit jamais effacer
    .map((x) => x.split(/[?#]/)[0]).filter((x) => x.startsWith(`${post.author}/`) && !/\.\.|%2e/i.test(x));
  if (paths.length) await admin.storage.from("post-images").remove(paths);
  const { error } = await admin.from("posts").delete().eq("id", id);
  if (error) return serverError("posts/[id]", error);
  if (post.quote_of) await recountReposts(admin, post.quote_of);
  return NextResponse.json({ ok: true });
}

/** GET /api/posts/:id, un post (page de partage). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const { data: row } = await admin.from("posts").select(POST_COLUMNS).eq("id", id).eq("hidden", false).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const v = await getWalletAddress();
  const [post] = await enrichPosts(admin, [row] as never, v ? normWallet(v) : null);
  return NextResponse.json({ post });
}
