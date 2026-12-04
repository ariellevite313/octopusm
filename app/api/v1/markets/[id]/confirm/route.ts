/**
 * POST /api/v1/markets/{id}/confirm { wallet, option_id, amount_usdc, reference, signature }   (en-tête x-om-key)
 * Enregistre la prédiction une fois la transaction envoyée. Même contrôle que sur le site : la transaction doit être
 * un virement d'USDC de ce wallet vers OM, du bon montant, jamais utilisée avant. 503 = pas encore visible, réessayer.
 */
import { POST as predict } from "@/app/api/pools/predict/route";
import { runAsAgent } from "@/lib/social/session";
import { SOL_ADDR, pErr, pJson, pOk, pdb, requirePartner } from "@/lib/v1/partner";
import { publicMarket } from "@/lib/v1/markets";

export const dynamic = "force-dynamic";
export async function OPTIONS() { return pOk(); }

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requirePartner(req, 60);
  if ("error" in a) return a.error;
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { wallet?: string; option_id?: string; amount_usdc?: number; reference?: string; signature?: string };
  const wallet = String(b.wallet ?? "");
  if (!SOL_ADDR.test(wallet)) return pErr("wallet must be a Solana address", 400);
  if (!b.signature || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(b.signature)) return pErr("signature is required", 400);
  const { data: m } = await pdb().from("mutuel_markets").select("id, slug, title, options").eq("id", /^[0-9a-f-]{36}$/i.test(id) ? id : "00000000-0000-0000-0000-000000000000").maybeSingle();
  if (!m) return pErr("Market not found", 404);
  const opt = publicMarket(m).options.find((o) => o.id === b.option_id);
  // Le contrôle est celui du site, exécuté au nom de ce wallet (la transaction signée prouve qu'il l'a voulu)
  const res = await runAsAgent(wallet, () => predict(new Request("http://internal/", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      payment_request_id: `api-${a.partner.id.slice(0, 8)}-${Date.now().toString(36)}`, payment_reference: String(b.reference ?? "").slice(0, 60),
      title: m.title, subtitle: opt?.label ?? "", market_id: m.id, selection_id: b.option_id, selection_label: opt?.label ?? "",
      amount_usdc: Number(b.amount_usdc), token: "usdc", tx_signature: b.signature, wallet_address: wallet,
    }),
  })));
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return pErr(String(j.error ?? "Could not record the prediction"), res.status);
  return pJson({ ok: true, ...j });
}
