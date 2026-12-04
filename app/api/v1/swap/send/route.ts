/**
 * POST /api/v1/swap/send { tx, swap_id? }   (en-tête x-om-key)
 * Envoie un swap déjà signé par l'utilisateur : bundle privé Jito (protège des sandwichs), sinon notre RPC.
 * Avec swap_id, le swap compte dans les chiffres de l'app (portail développeurs).
 */
import bs58 from "bs58";
import { VersionedTransaction } from "@solana/web3.js";
import { solanaConnection } from "@/lib/solana/rpc";
import { pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }
const JITO = "https://mainnet.block-engine.jito.wtf/api/v1/transactions?bundleOnly=true";

export async function POST(req: Request) {
  const a = await requirePartner(req, 120);
  if ("error" in a) return a.error;
  const b = (await req.json().catch(() => ({}))) as { tx?: string; swap_id?: string };
  const tx = String(b.tx ?? "");
  if (!tx || tx.length > 3000 || !/^[A-Za-z0-9+/=]+$/.test(tx)) return pErr("Invalid transaction", 400);
  let sig: string;
  try { sig = bs58.encode(VersionedTransaction.deserialize(Buffer.from(tx, "base64")).signatures[0]); } catch { return pErr("Invalid transaction", 400); }
  const mark = async () => {
    if (b.swap_id && /^[0-9a-f-]{36}$/i.test(b.swap_id)) await pdb().from("partner_swaps").update({ signature: sig }).eq("id", b.swap_id).eq("partner_id", a.partner.id).is("signature", null).then(() => {}, () => {});
  };
  try {
    const r = await fetch(JITO, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [tx, { encoding: "base64" }] }) });
    const j = (await r.json().catch(() => ({}))) as { result?: string };
    if (r.ok && typeof j.result === "string") { await mark(); return pJson({ signature: j.result, via: "jito" }); }
  } catch { /* repli ci-dessous */ }
  try {
    const signature = await solanaConnection().sendRawTransaction(Buffer.from(tx, "base64"), { skipPreflight: false, maxRetries: 3 });
    await mark();
    return pJson({ signature, via: "rpc" });
  } catch (e) {
    const m = (e as Error).message ?? "";
    return pErr(/insufficient/i.test(m) ? "Insufficient balance for this swap" : "This swap would fail right now, try again", 400);
  }
}
