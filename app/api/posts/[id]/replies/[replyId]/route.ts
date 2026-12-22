/** DELETE /api/posts/:id/replies/:replyId : l'auteur de la réponse (ou du post) la supprime, avec ses réponses. */
import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { UUID_RE } from "@/lib/social/posts";

const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; replyId: string }> }) {
  const { id, replyId } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(replyId)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const s = await requireWallet();
  if ("error" in s) return s.error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;
  const [{ data: r }, { data: post }] = await Promise.all([
    admin.from("post_replies").select("id, author, parent_id").eq("id", replyId).eq("post_id", id).maybeSingle(),
    admin.from("posts").select("author").eq("id", id).maybeSingle(),
  ]);
  if (!r || !post) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const me = norm(s.wallet);
  if (norm(r.author) !== me && norm(post.author) !== me) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await admin.from("post_replies").delete().eq("parent_id", replyId).eq("post_id", id);
  const { error } = await admin.from("post_replies").delete().eq("id", replyId);
  if (error) return serverError("posts/[id]/replies/[replyId]", error);
  if (r.parent_id) {
    const { count: rc } = await admin.from("post_replies").select("id", { count: "exact", head: true }).eq("parent_id", r.parent_id);
    await admin.from("post_replies").update({ reply_count: rc ?? 0 }).eq("id", r.parent_id);
  }
  const { count } = await admin.from("post_replies").select("id", { count: "exact", head: true }).eq("post_id", id);
  await admin.from("posts").update({ reply_count: count ?? 0 }).eq("id", id);
  return NextResponse.json({ ok: true, reply_count: count ?? 0 });
}
