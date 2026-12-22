import { serverError } from "@/lib/api-error";
import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import type { MarketCommentEnriched } from "@/lib/supabase/types";
import { getProfiles, applyProfiles, commentWallets } from "@/lib/profiles";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: marketId } = await params;
  if (!UUID_RE.test(marketId))
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const url    = new URL(req.url);
  const wallet = url.searchParams.get("wallet") ?? null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  const { data: rows, error } = await admin
    .from("updown_market_comments")
    .select("*")
    .eq("market_id", marketId)
    .order("created_at", { ascending: true });

  if (error) return serverError("updown/[id]/comments", error);

  const comments = (rows ?? []) as Array<Record<string, unknown>>;

  let likedSet = new Set<string>();
  if (wallet) {
    const { data: likes } = await admin
      .from("updown_market_comment_likes")
      .select("comment_id")
      .eq("wallet_address", wallet);
    likedSet = new Set((likes ?? []).map((l: { comment_id: string }) => l.comment_id));
  }

  const uniqueWallets = [...new Set(comments.map((c) => c.wallet_address as string))];
  const octoMap: Record<string, number> = {};
  if (uniqueWallets.length > 0) {
    const { data: octoRows } = await admin
      .from("octo_transactions")
      .select("wallet_address, amount")
      .in("wallet_address", uniqueWallets);
    for (const row of (octoRows ?? []) as { wallet_address: string; amount: number }[]) {
      octoMap[row.wallet_address] = (octoMap[row.wallet_address] ?? 0) + (row.amount ?? 0);
    }
  }

  const topLevel: MarketCommentEnriched[] = [];
  const byId: Record<string, MarketCommentEnriched> = {};

  for (const c of comments) {
    const enriched: MarketCommentEnriched = {
      id:             c.id as string,
      market_id:      c.market_id as string,
      wallet_address: c.wallet_address as string,
      username:       c.username as string | null,
      avatar_src:     c.avatar_src as string | null,
      content:        c.content as string,
      parent_id:      c.parent_id as string | null,
      like_count:     c.like_count as number,
      created_at:     c.created_at as string,
      liked_by_me:    likedSet.has(c.id as string),
      octo_balance:   octoMap[c.wallet_address as string] ?? 0,
      replies:        [],
    };
    byId[enriched.id] = enriched;
    if (!c.parent_id) topLevel.push(enriched);
  }

  for (const c of comments) {
    if (c.parent_id && byId[c.parent_id as string] && byId[c.id as string]) {
      byId[c.parent_id as string].replies.push(byId[c.id as string]);
    }
  }

  applyProfiles(topLevel, await getProfiles(admin, commentWallets(topLevel)));
  return NextResponse.json(topLevel);
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: marketId } = await params;
  if (!UUID_RE.test(marketId))
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const supabase = await createClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: { user } } = await (supabase as any).auth.getUser();
  const sessionWallet: string | null = user?.app_metadata?.wallet_address ?? null;
  if (!sessionWallet)
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });

  let body: { content?: string; parent_id?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const content   = (body.content ?? "").trim();
  const parent_id = body.parent_id ?? null;

  if (!content || content.length < 1 || content.length > 1000)
    return NextResponse.json({ error: "Content must be 1–1000 characters" }, { status: 400 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  if (parent_id) {
    const { data: parent } = await admin
      .from("updown_market_comments")
      .select("id, market_id, parent_id")
      .eq("id", parent_id)
      .maybeSingle();
    if (!parent || parent.market_id !== marketId)
      return NextResponse.json({ error: "Invalid parent comment" }, { status: 400 });
    if (parent.parent_id)
      return NextResponse.json({ error: "Cannot reply to a reply" }, { status: 400 });
  }

  const { data: walletRow } = await admin
    .from("wallets")
    .select("username, avatar_src")
    .eq("address", sessionWallet)
    .maybeSingle();

  const { data, error } = await admin
    .from("updown_market_comments")
    .insert({
      market_id:      marketId,
      parent_id,
      wallet_address: sessionWallet,
      username:       walletRow?.username ?? null,
      avatar_src:     walletRow?.avatar_src ?? null,
      content,
    })
    .select()
    .single();

  if (error) return serverError("updown/[id]/comments", error);

  const { data: octoRows } = await admin
    .from("octo_transactions")
    .select("amount")
    .eq("wallet_address", sessionWallet);
  const octo_balance: number = ((octoRows ?? []) as { amount: number }[])
    .reduce((sum, r) => sum + (r.amount ?? 0), 0);

  return NextResponse.json(
    { ...data, octo_balance, like_count: 0, liked_by_me: false, replies: [] },
    { status: 201 }
  );
}
