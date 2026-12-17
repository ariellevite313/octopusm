/**
 * POST /api/nft/tx { id, tx } : reçoit une transaction NFT signée par le wallet (préparée par /list, /cancel ou /buy),
 * vérifie qu'elle est exactement celle préparée, ajoute la signature de la clé du marché pour un achat,
 * l'envoie, attend sa confirmation, puis enregistre la vente, le retrait ou l'achat. Renvoie { signature }.
 */
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { NextResponse } from "next/server";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { getNftAsset, marketKeypair, marketPubkey, nftTokenAccount, sameInstructions } from "@/lib/nft/market";
import { applyBuy, applyCancel, applyList } from "@/lib/nft/apply";
import { fail, isUuid, nftDb, recordLaunch, recordMint, solanaSession } from "@/lib/nft/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const TTL_MS = 4 * 60_000;

export async function POST(req: Request) {
  // Toujours une réponse JSON lisible, jamais une page d'erreur
  try { return await handle(req); }
  catch (e) { console.error("[nft-tx]", e instanceof Error ? e.message : e); return fail("Something went wrong on our side, please try again", 500); }
}

async function handle(req: Request) {
  { const lim = await limited(req, "nft-tx", 30); if (lim) return lim; }
  const s = await solanaSession();
  if ("error" in s) return s.error;
  const b = (await req.json().catch(() => ({}))) as { id?: unknown; tx?: unknown };
  if (!isUuid(b.id) || typeof b.tx !== "string" || b.tx.length > 4000 || !/^[A-Za-z0-9+/=]+$/.test(b.tx)) return fail("Invalid transaction");
  const db = nftDb();
  const { data: p } = await db.from("nft_pending").select("*").eq("id", b.id).maybeSingle();
  if (!p || p.wallet !== s.wallet) return fail("Transaction not found", 404);
  if (p.used) {
    // Déjà envoyée mais pas encore confirmée la première fois : on regarde où elle en est
    if (!p.payload?.sig || p.payload?.applied) return fail("This transaction was already sent", 409);
    const st = await solanaConnection().getSignatureStatus(p.payload.sig, { searchTransactionHistory: true }).catch(() => null);
    if (st?.value?.err) return fail("The transaction failed on the network", 400);
    const cs = st?.value?.confirmationStatus;
    if (cs !== "confirmed" && cs !== "finalized") return NextResponse.json({ signature: p.payload.sig, pending: true }, { status: 202 });
    return effect(p, s.wallet, p.payload.sig);
  }
  if (Date.now() - new Date(p.created_at).getTime() > TTL_MS) return fail("This transaction expired, please try again", 410);

  let posted: Transaction;
  try { posted = Transaction.from(Buffer.from(b.tx, "base64")); } catch { return fail("Invalid transaction"); }
  const prepared = Transaction.from(Buffer.from(p.tx, "base64"));
  const me = new PublicKey(s.wallet);
  if (!posted.feePayer?.equals(me)) return fail("Invalid transaction");
  if (!posted.signatures.find((x) => x.publicKey.equals(me))?.signature) return fail("Wallet signature missing");
  // Le wallet ne doit pas changer le blockhash : sinon la validité calculée au départ ne vaut plus
  if (posted.recentBlockhash !== prepared.recentBlockhash) return fail("Your wallet changed the transaction. Please try again");
  if (!sameInstructions(posted, prepared)) {
    // Dans les journaux : quel programme le wallet a ajouté ou changé (jamais les clés)
    const sig = (t: Transaction) => t.instructions.map((ix) => `${ix.programId.toBase58().slice(0, 8)}:${Buffer.from(ix.data.subarray(0, 2)).toString("hex")}`).join(",");
    console.warn("[nft-tx] mismatch", p.kind, "posted", sig(posted), "prepared", sig(prepared));
    return fail("Transaction does not match the prepared one, please try again");
  }
  // Blockhash expiré (signature trop lente) : on le dit clairement, sans bloquer la transaction préparée
  const conn = solanaConnection();
  const height = await conn.getBlockHeight("confirmed").catch(() => null);
  if (height != null && height > Number(p.payload.lastValidBlockHeight)) return fail("This transaction expired, please try again", 410);

  // La clé du marché signe seulement un achat préparé par le serveur
  // Création d'un NFT : le nouveau compte du NFT signe aussi (sa clé n'a servi qu'à préparer cette transaction)
  if (p.kind === "mint" || p.kind === "collection") {
    const kp = Keypair.fromSecretKey(bs58.decode(String(p.payload.assetSecret ?? "")));
    if (kp.publicKey.toBase58() !== p.mint || !posted.signatures.some((x) => x.publicKey.equals(kp.publicKey))) return fail("Invalid transaction");
    posted.partialSign(kp);
  }
  if (p.kind === "buy") {
    // L'annonce doit être encore active, au même prix et du même vendeur qu'à la préparation
    const { data: l } = await db.from("nft_listings").select("status, seller, price, currency, reserved_for").eq("id", p.payload?.listingId).maybeSingle();
    if (!l || l.status !== "active" || l.seller !== p.payload.seller || Number(l.price) !== Number(p.payload.price) || l.currency !== p.payload.currency
      || (l.reserved_for && l.reserved_for !== s.wallet)) return fail("This NFT is no longer for sale at this price", 409);
    const kp = marketKeypair();
    if (!posted.signatures.some((x) => x.publicKey.equals(kp.publicKey))) return fail("Invalid transaction");
    posted.partialSign(kp);
  }

  // Un seul envoi par transaction préparée
  const { data: lock } = await db.from("nft_pending").update({ used: true }).eq("id", p.id).eq("used", false).select("id");
  if (!lock?.length) return fail("This transaction was already sent", 409);

  let signature: string;
  try {
    signature = await conn.sendRawTransaction(posted.serialize(), { skipPreflight: false, maxRetries: 3 });
  } catch (e) {
    // Rien n'est parti : la transaction préparée peut être réessayée
    await db.from("nft_pending").update({ used: false }).eq("id", p.id).then(() => {}, () => {});
    const m = (e as Error).message ?? "";
    if (/blockhash not found|block height exceeded/i.test(m)) return fail("This transaction expired, please try again", 410);
    return fail(/insufficient/i.test(m) ? "Not enough balance for this" : "The transaction was rejected by the network, please try again", 400);
  }
  await db.from("nft_pending").update({ payload: { ...p.payload, sig: signature } }).eq("id", p.id);
  // Attente courte (20 s au plus) : au-delà, le navigateur redemande (réponse « pending »), aucune requête ne reste bloquée
  const status = await Promise.race([
    conn.confirmTransaction({ signature, blockhash: posted.recentBlockhash!, lastValidBlockHeight: Number(p.payload.lastValidBlockHeight) }, "confirmed").then((r) => (r.value.err ? "failed" : "ok"), () => "pending"),
    new Promise<string>((r) => setTimeout(() => r("pending"), 20_000)),
  ]);
  if (status === "failed") return fail("The transaction failed on the network", 400);
  if (status === "pending") return NextResponse.json({ signature, pending: true }, { status: 202 });

  return effect(p, s.wallet, signature);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function effect(p: any, wallet: string, signature: string) {
  const db = nftDb();
  const conn = solanaConnection();
  const me = new PublicKey(wallet);
  if (p.kind === "list") {
    // Vérifie que l'autorisation est bien en place avant d'afficher la vente
    if (p.payload.standard === "nft") {
      const acc = await nftTokenAccount(conn, me, new PublicKey(p.mint)).catch(() => null);
      if (!acc || acc.delegate !== marketPubkey().toBase58()) return fail("The listing could not be verified, please try again", 409);
    } else {
      const a = await getNftAsset(p.mint).catch(() => null);
      if (a && a.transferDelegate && a.transferDelegate !== marketPubkey().toBase58()) return fail("The listing could not be verified, please try again", 409);
    }
  }
  // Effet enregistré une seule fois
  const { data: once } = await db.from("nft_pending").update({ payload: { ...p.payload, assetSecret: undefined, sig: signature, applied: true } }).eq("id", p.id).filter("payload->applied", "is", null).select("id");
  if (!once?.length) return NextResponse.json({ signature });
  if (p.kind === "list") {
    const r = await applyList(wallet, p.mint, p.payload);
    if (r.error) return fail(r.error, 500);
    return NextResponse.json({ signature, listingId: r.id });
  }
  if (p.kind === "cancel") { await applyCancel(p.payload.listingId); return NextResponse.json({ signature }); }
  if (p.kind === "mint") {
    await recordMint(p, wallet, signature);
    return NextResponse.json({ signature, mint: p.mint });
  }
  if (p.kind === "collection") {
    await recordLaunch(p, wallet, signature);
    return NextResponse.json({ signature, mint: p.mint });
  }
  await applyBuy(wallet, signature, { ...p.payload, mint: p.mint });
  return NextResponse.json({ signature });
}
