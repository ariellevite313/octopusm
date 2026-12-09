/**
 * POST /api/warren/tip { sig, to, amount, postId? } : enregistre un pourboire en $WARREN déjà envoyé on-chain.
 * La transaction est relue sur Solana : elle doit retirer au moins `amount` $WARREN à l'envoyeur et les donner au destinataire.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { UUID_RE } from "@/lib/social/posts";
import { WARREN_MINT } from "@/lib/warren";

type Bal = { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } };

export async function POST(req: Request) {
  { const lim = await limited(req, "warren-tip", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const j = (await req.json().catch(() => ({}))) as { sig?: string; to?: string; amount?: number; postId?: string };
  const sig = String(j.sig ?? ""), to = String(j.to ?? ""), amount = Number(j.amount);
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to) || !(amount > 0)) return NextResponse.json({ error: "Invalid tip" }, { status: 400 });
  const postId = j.postId && UUID_RE.test(j.postId) ? j.postId : null;

  // La transaction peut mettre quelques secondes à être visible
  let tx = null;
  for (let i = 0; i < 6 && !tx; i++) {
    tx = await solanaConnection().getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
    if (!tx) await new Promise((r) => setTimeout(r, 1500));
  }
  if (!tx) return NextResponse.json({ error: "Transaction not found yet, try again in a moment" }, { status: 202 });
  if (tx.meta?.err) return NextResponse.json({ error: "Transaction failed" }, { status: 400 });
  const delta = (owner: string) => {
    const sum = (list: Bal[] | null | undefined) => (list ?? []).filter((b) => b.mint === WARREN_MINT && b.owner === owner).reduce((n, b) => n + Number(b.uiTokenAmount.uiAmount ?? 0), 0);
    return sum(tx!.meta?.postTokenBalances as Bal[]) - sum(tx!.meta?.preTokenBalances as Bal[]);
  };
  if (delta(to) < amount * 0.999 || delta(s.wallet) > -amount * 0.999) return NextResponse.json({ error: "This transaction is not this tip" }, { status: 400 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { error } = await db.from("warren_tips").insert({ sig, sender: s.wallet, recipient: to, amount, post_id: postId });
  if (error && !/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: "Tips are not available yet" }, { status: 503 });
  if (!error) await db.from("notifications").insert({ wallet: to, kind: "warren", actor: s.wallet, post_id: postId, data: { amount } }).then(() => {}, () => {});
  return NextResponse.json({ ok: true });
}
