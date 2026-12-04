/**
 * POST /api/v1/nft/submit { id, buyer, tx }   (en-tête x-om-key)
 * Envoie un achat signé par l'acheteur : OM vérifie que c'est bien la transaction préparée, ajoute sa signature
 * (transfert du NFT) et l'envoie. Réponse { signature, done } ou { pending: true } (rappeler avec le même corps).
 */
import { POST as send } from "@/app/api/nft/tx/route";
import { forward } from "@/lib/v1/forward";
import { runAsAgent } from "@/lib/social/session";
import { SOL_ADDR, pErr, pJson, pOk, requirePartner } from "@/lib/v1/partner";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function OPTIONS() { return pOk(); }

export async function POST(req: Request) {
  const a = await requirePartner(req, 120);
  if ("error" in a) return a.error;
  const b = (await req.json().catch(() => ({}))) as { id?: string; buyer?: string; tx?: string };
  if (!b.buyer || !SOL_ADDR.test(b.buyer)) return pErr("buyer must be a Solana address", 400);
  if (!b.id || !b.tx) return pErr("id and tx are required", 400);
  const r = await runAsAgent(b.buyer, () => forward(send as never, "/api/nft/tx", { method: "POST", headers: { "Content-Type": "application/json", "x-real-ip": `partner-${a.partner.id}` }, body: JSON.stringify({ id: b.id, tx: b.tx }) }));
  if (r.status >= 400) return pErr(String(r.data.error ?? "Could not send the purchase"), r.status);
  return pJson(r.data, r.status);
}
