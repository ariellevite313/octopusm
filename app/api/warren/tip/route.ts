/**
 * POST /api/warren/tip { sig, to, amount, postId?, token? } : enregistre un pourboire en $WARREN (ou $AURA) déjà envoyé on-chain.
 * La transaction est relue sur Solana : elle doit retirer au moins `amount` de ce token à l'envoyeur et les donner au destinataire.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { rateHit } from "@/lib/rate-limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { UUID_RE } from "@/lib/social/posts";
import { WARREN_MINT } from "@/lib/warren";
import { AURA_MINT } from "@/lib/aura";

type Bal = { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } };

export async function POST(req: Request) {
  { const lim = await limited(req, "warren-tip", 30, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const j = (await req.json().catch(() => ({}))) as { sig?: string; to?: string; amount?: number; postId?: string; replyId?: string; token?: string };
  const sig = String(j.sig ?? ""), to = String(j.to ?? ""), amount = Number(j.amount);
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(sig) || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to) || !(amount > 0)) return NextResponse.json({ error: "Invalid tip" }, { status: 400 });
  const isAura = j.token === "AURA";
  const mint = isAura ? AURA_MINT : WARREN_MINT, table = isAura ? "aura_tips" : "warren_tips";
  if (!mint || (j.token != null && j.token !== "AURA" && j.token !== "WARREN")) return NextResponse.json({ error: "Invalid tip" }, { status: 400 });
  if (to === s.wallet) return NextResponse.json({ error: "Invalid tip" }, { status: 400 });
  if (!(await rateHit(`warren-tip:${s.wallet}`, 12, 60_000))) return NextResponse.json({ error: "Too many requests, slow down" }, { status: 429 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  // Le post doit appartenir au destinataire, sinon le pourboire n'est rattaché à aucun post
  let postId: string | null = null;
  if (j.postId && UUID_RE.test(j.postId)) {
    const { data: p } = await db.from("posts").select("author").eq("id", j.postId).maybeSingle();
    if (p?.author === to) postId = j.postId;
  }
  // Tip sur un commentaire : le commentaire doit être du destinataire (et du post indiqué)
  let replyId: string | null = null;
  if (j.replyId && UUID_RE.test(j.replyId)) {
    const { data: r } = await db.from("post_replies").select("author, post_id").eq("id", j.replyId).maybeSingle();
    if (r?.author === to) { replyId = j.replyId; postId = r.post_id ?? postId; }
  }

  // Une seule lecture par appel : le client réessaie (202) le temps que la transaction soit visible
  const tx = await solanaConnection().getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }).catch(() => null);
  if (!tx) return NextResponse.json({ error: "Transaction not found yet, try again in a moment" }, { status: 202 });
  if (tx.meta?.err) return NextResponse.json({ error: "Transaction failed" }, { status: 400 });
  // Un vieux transfert ne peut pas être présenté comme un nouveau pourboire
  if (!tx.blockTime || Date.now() / 1000 - tx.blockTime > 15 * 60) return NextResponse.json({ error: "Transaction too old" }, { status: 400 });
  const delta = (owner: string) => {
    const sum = (list: Bal[] | null | undefined) => (list ?? []).filter((b) => b.mint === mint && b.owner === owner).reduce((n, b) => n + Number(b.uiTokenAmount.uiAmount ?? 0), 0);
    return sum(tx.meta?.postTokenBalances as Bal[]) - sum(tx.meta?.preTokenBalances as Bal[]);
  };
  // Montant lu sur la chaîne (jamais celui envoyé par le client)
  const real = delta(to);
  if (!(real > 0) || real < amount * 0.999 || delta(s.wallet) > -real * 0.999) return NextResponse.json({ error: "This transaction is not this tip" }, { status: 400 });

  const row = { sig, sender: s.wallet, recipient: to, amount: real, post_id: replyId ? null : postId };
  let { error } = await db.from(table).insert(replyId ? { ...row, reply_id: replyId } : row);
  // Colonne reply_id pas encore créée (migration 20270123) : le tip est gardé sans le commentaire
  if (error && replyId && /reply_id/i.test(error.message)) ({ error } = await db.from(table).insert(row));
  if (error && !/duplicate|unique/i.test(error.message)) return NextResponse.json({ error: "Tips are not available yet" }, { status: 503 });
  if (!error) await db.from("notifications").insert({ wallet: to, kind: "warren", actor: s.wallet, post_id: postId, ref: sig, data: { amount: real, sig, ...(isAura ? { token: "AURA" } : {}) } }).then(() => {}, () => {});
  return NextResponse.json({ ok: true });
}
