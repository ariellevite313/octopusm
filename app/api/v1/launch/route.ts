/**
 * /api/v1/launch, launch a Solana token from code (AI agents, bots, scripts).
 *
 *   GET  → machine-readable description of the flow
 *   POST → step 1: create the token + build the two transactions to sign
 *
 * Flow (all JSON):
 *   1. POST /api/v1/launch                      → { token_id, tx_a } (tx_a pays the platform fee)
 *   2. sign tx_a with the creator keypair → POST /api/v1/launch/{id}/submit {step:"a", ...} → { mint, tx_b }
 *   3. sign tx_b with the creator keypair → POST /api/v1/launch/{id}/submit {step:"b", ...}
 *   4. POST /api/v1/launch/{id}/confirm {tx_signature, wallet}
 *
 * The server never holds the creator key: every transaction must be signed by the creator wallet.
 */
import { POST as createToken } from "@/app/api/launchpad/create/route";
import { nameTickerError } from "@/lib/launch/name-rules";
import { POST as prepareTx } from "@/app/api/launchpad/[id]/prepare-tx/route";
import { BASE58_RE, callJson, getIp, lErr, lJson, lOk } from "@/lib/v1/launch";
import { rateHit } from "@/lib/rate-limit";
import { runAsAgent } from "@/lib/social/session";
import { optionalPartner, pdb } from "@/lib/v1/partner";
import { solanaConnection } from "@/lib/solana/rpc";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";

export async function OPTIONS() { return lOk(); }
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { MAX_LOGO_BYTES } from "@/lib/launch/whitepaper";
const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export async function GET() {
  return lJson({
    name: "OMdotfun agent launch API",
    version: "1.0.0",
    chain: "solana",
    docs: "https://omdot.fun/agents",
    steps: [
      { n: 1, method: "POST", path: "/api/v1/launch", body: "{ wallet, name, ticker, description, category?, logo_base64?, logo_mime?, website?, twitter?, telegram?, supply?, first_buy_sol? }", returns: "{ token_id, tx_a }", note: "tx_a pays the platform fee. The token address (mint) and tx_b are created once it is paid" },
      { n: 2, method: "POST", path: "/api/v1/launch/{token_id}/submit", body: "{ wallet, step: \"a\", signed_tx_base64 }", returns: "{ signature, status, mint, tx_b }" },
      { n: 3, method: "POST", path: "/api/v1/launch/{token_id}/submit", body: "{ wallet, step: \"b\", signed_tx_base64 }", returns: "{ signature, status }" },
      { n: 4, method: "POST", path: "/api/v1/launch/{token_id}/confirm", body: "{ wallet, tx_signature }", returns: "{ ok, pool_address }" },
      { n: 5, optional: true, method: "POST", path: "/api/v1/launch/{token_id}/submit", body: "{ wallet, step: \"partner_fee\", signed_tx_base64 }", returns: "{ signature, status }", note: "Only for apps with an API key (x-om-key) that set partner_fee_sol: the creator pays the app's own fee, OM fees are unchanged" },
    ],
    limits: { launches_per_wallet_per_hour: 3, launches_per_ip_per_hour: 6, logo_max_bytes: MAX_LOGO_BYTES },
    categories: ["Meme", "Utility", "AI", "Gaming", "DeFi", "NFT", "x402"],
  });
}

type Body = {
  wallet?: string; name?: string; ticker?: string; description?: string; category?: string;
  logo_base64?: string; logo_mime?: string;
  website?: string; twitter?: string; telegram?: string; discord?: string;
  supply?: number; first_buy_sol?: number;
  /** App partenaire (en-tête x-om-key) : ses propres frais en SOL, payés par le créateur à son wallet, en plus de ceux d'OM */
  partner_fee_sol?: number;
};

export async function POST(req: Request) {
  let b: Body;
  try { b = (await req.json()) as Body; } catch { return lErr("Invalid JSON body", 400); }

  const wallet = (b.wallet ?? "").trim();
  if (!BASE58_RE.test(wallet)) return lErr("wallet must be a valid Solana address", 400);
  if (!b.name?.trim() || !b.ticker?.trim()) return lErr("name and ticker are required", 400);
  { const e = nameTickerError(b.name, b.ticker); if (e) return lErr(e, 400); }
  if ((b.description ?? "").length > 1000) return lErr("description too long (max 1000)", 400);

  // Partenaire (clé facultative) : il peut ajouter ses frais, jamais toucher à ceux d'OM
  const partner = await optionalPartner(req);
  if (req.headers.get("x-om-key") && !partner) return lErr("Invalid API key", 401);
  const pFee = Number(b.partner_fee_sol ?? 0);
  if (b.partner_fee_sol !== undefined && (!partner || !Number.isFinite(pFee) || pFee < 0 || pFee > 1)) return lErr(partner ? "partner_fee_sol must be between 0 and 1" : "partner_fee_sol needs an API key (x-om-key)", 400);

  const ip = getIp(req);
  if (!(await rateHit(`launch:w:${wallet}`, 3, 3_600_000)) || !(await rateHit(`launch:ip:${ip}`, 6, 3_600_000))) {
    return lErr("Rate limit reached, try again later", 429);
  }

  const firstBuy = b.first_buy_sol && b.first_buy_sol > 0 ? Number(b.first_buy_sol) : 0;
  const payload = {
    name: b.name.trim(), ticker: b.ticker.trim().toUpperCase(),
    category: b.category ?? "Meme", description: b.description ?? "",
    website: b.website ?? "", twitter: b.twitter ?? "", telegram: b.telegram ?? "", discord: b.discord ?? "",
    supply: b.supply ?? 1_000_000_000, creator_fee_pct: 1,
    fee_recipients: [], share_top100: false, share_top100_pct: 5,
    first_buy_enabled: firstBuy > 0, first_buy_amount: firstBuy,
    is_scheduled: false, scheduled_at: null,
    creator_wallet: wallet, chain: "solana",
  };

  const form = new FormData();
  form.set("payload", JSON.stringify(payload));
  if (b.logo_base64) {
    const mime = b.logo_mime ?? "image/png";
    if (!LOGO_TYPES.has(mime)) return lErr("logo_mime must be png, jpeg, webp or gif", 400);
    const buf = Buffer.from(b.logo_base64, "base64");
    if (buf.length === 0 || buf.length > MAX_LOGO_BYTES) return lErr("logo must be 1 byte to 1 MB", 400);
    form.set("logo", new Blob([new Uint8Array(buf)], { type: mime }), `logo.${mime.split("/")[1]}`);
  }

  const created = await runAsAgent(wallet, () => createToken(new Request("http://internal/", { method: "POST", body: form })));
  const cd = (await created.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!created.ok || !cd.id) return lErr(cd.error ?? "Could not create token", created.status || 500);

  const prep = await callJson(prepareTx as never, cd.id, { walletAddress: wallet });
  if (prep.status >= 400) return lErr(String(prep.data.error ?? "Could not prepare transactions"), prep.status, { token_id: cd.id });

  // Frais du partenaire : une transaction à part (créateur vers le wallet du partenaire), les transactions d'OM ne changent pas
  let txPartner: string | null = null;
  if (partner) {
    await pdb().from("partner_launches").upsert({ token_id: cd.id, partner_id: partner.id, partner_fee_sol: pFee }, { onConflict: "token_id" }).then(() => {}, () => {});
    if (pFee > 0) {
      const conn = solanaConnection();
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const t = new Transaction({ feePayer: new PublicKey(wallet), blockhash, lastValidBlockHeight })
        .add(SystemProgram.transfer({ fromPubkey: new PublicKey(wallet), toPubkey: new PublicKey(partner.payout_wallet), lamports: Math.round(pFee * LAMPORTS_PER_SOL) }));
      txPartner = t.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
    }
  }

  return lJson({
    token_id: cd.id,
    ...(txPartner ? { tx_partner_fee: txPartner, partner_fee_sol: pFee } : {}),
    mint: prep.data.mintAddress ?? null,
    tx_a: prep.data.txABase64 ?? null,
    tx_b: prep.data.txBBase64 ?? null,
    note: "Sign tx_a (platform fee) and POST it to /submit with step a: the answer gives mint and tx_b. Sign tx_b (partialSign, keep existing signatures) and POST it with step b. Blockhashes expire in about 60s: sign quickly, or call POST /api/v1/launch/{id} with { wallet } to get fresh transactions.",
  }, 201);
}
