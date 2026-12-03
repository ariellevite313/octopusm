/** PATCH /api/agent-wallets/[id] : plafonds, permissions, pause et règles de trading de Janus (uniquement par l'humain qui a connecté l'IA). */
import { NextResponse } from "next/server";
import { requireWallet } from "@/lib/social/session";
import { AgentWalletError, updateWallet } from "@/lib/agent-wallet/server";
import { parseLimits } from "@/lib/agent-wallet/limits";
import { parseRules } from "@/lib/agent-wallet/rules";
import { requireSecondFactor } from "@/lib/twofa";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const p = parseLimits(body);
  if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
  const r = parseRules(body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  Object.assign(p.v, r.v);
  if (!Object.keys(p.v).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  // Mettre l'IA en pause ne demande jamais de code ; tout le reste (plafonds, permissions, reprise) oui
  const onlyPause = Object.keys(p.v).length === 1 && p.v.paused === true;
  if (!onlyPause) { const f = await requireSecondFactor(s.wallet, req); if (f) return f; }
  try { await updateWallet(s.wallet, id, p.v); return NextResponse.json({ ok: true }); }
  catch (e) { return NextResponse.json({ error: e instanceof AgentWalletError ? e.message : "Could not save" }, { status: 400 }); }
}
