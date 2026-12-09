/**
 * GET  /api/squads : les squads (autour d'un token), les plus peuplées d'abord.
 * POST /api/squads { name, description, mint } : crée une squad pour 10 000 Omero (gratuit pour l'admin) ; il faut détenir au moins 1 $ du token.
 */
import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { solanaConnection } from "@/lib/solana/rpc";
import { jupTokens } from "@/lib/bags";
import { moderateText } from "@/lib/moderation";
import { isAdminCaller } from "@/lib/auth/is-admin";
import { SQUAD_COST, SQUAD_CREATE_MIN_USD, heldUsd, isSolMint, listSquads, validName } from "@/lib/squads";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, [string, number]> = {
  name_taken: ["This squad name is already taken", 409],
  insufficient_balance: ["Not enough Omero (10,000 needed)", 402],
  invalid: ["Invalid squad", 400],
};

export async function GET() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  try { return NextResponse.json({ squads: await listSquads(db) }); }
  catch { return NextResponse.json({ squads: [] }); }
}

export async function POST(req: Request) {
  { const lim = await limited(req, "squad-create", 5, 60_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  if (s.wallet.startsWith("0x")) return NextResponse.json({ error: "Squads use Solana tokens: connect a Solana wallet" }, { status: 400 });
  const j = (await req.json().catch(() => ({}))) as { name?: string; description?: string; mint?: string };
  const name = (j.name ?? "").trim().replace(/\s+/g, " ");
  const description = (j.description ?? "").trim().slice(0, 280);
  const mint = (j.mint ?? "").trim();
  if (!validName(name)) return NextResponse.json({ error: "Name: 3 to 24 letters or numbers" }, { status: 400 });
  if (!isSolMint(mint)) return NextResponse.json({ error: "Paste the token address (Solana)" }, { status: 400 });
  if ((await moderateText(`${name}\n${description}`)) === "blocked") return NextResponse.json({ error: "This squad goes against our rules" }, { status: 400 });

  // Le token doit exister ; on garde son symbole et son logo
  const [info, jup] = await Promise.all([solanaConnection().getParsedAccountInfo(new PublicKey(mint)).catch(() => null), jupTokens([mint])]);
  if ((info?.value?.data as { parsed?: { type?: string } } | undefined)?.parsed?.type !== "mint") return NextResponse.json({ error: "Token not found" }, { status: 404 });
  const t = jup.get(mint);
  const admin = await isAdminCaller().catch(() => false);
  const held = await heldUsd(s.wallet, mint, t?.usdPrice ?? null);
  if (held == null && !admin) return NextResponse.json({ error: "Network busy, retrying" }, { status: 503 });
  if (!admin && (held ?? 0) < SQUAD_CREATE_MIN_USD) return NextResponse.json({ error: "Hold at least $10 of this token to create its squad" }, { status: 403 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  // L'admin crée des squads sans payer d'Omero
  const cost = admin ? 0 : SQUAD_COST;
  const logo = t?.icon && /^https:\/\//.test(t.icon) ? t.icon : null;
  const { data, error } = await db.rpc("create_token_squad", {
    p_wallet: s.wallet, p_name: name, p_desc: description, p_mint: mint, p_symbol: (t?.symbol ?? "").slice(0, 16) || null, p_logo: logo, p_cost: cost, p_held_usd: held ?? 0, p_official: admin,
  });
  if (error) return NextResponse.json({ error: "Squads are not available yet" }, { status: 503 });
  if (data?.error) { const [m, c] = ERRORS[data.error] ?? ["Something went wrong", 400]; return NextResponse.json({ error: m }, { status: c }); }
  return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
}
