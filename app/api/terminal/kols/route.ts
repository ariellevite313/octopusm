/**
 * GET /api/terminal/kols : wallets de KOL Solana (adresse et nom) pour le filtre « KOL » de l'activité.
 * La liste vient du classement public de kolscan.io, relu au plus toutes les 12 h et gardée en base (kol_wallets).
 * Si kolscan ne répond pas, la dernière liste connue est renvoyée.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { limited } from "@/lib/limit";

export const dynamic = "force-dynamic";
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const REFRESH_MS = 12 * 3600_000;
let mem: { at: number; list: { address: string; name: string | null }[] } | null = null;

/** Lit la page du classement : liens /account/<adresse> et le nom affiché juste avant ou dans le lien. */
async function fromKolscan(): Promise<{ address: string; name: string | null }[]> {
  const out = new Map<string, string | null>();
  for (const period of ["", "?timeframe=7", "?timeframe=30"]) {
    const r = await fetch(`https://kolscan.io/leaderboard${period}`, { headers: { "User-Agent": "Mozilla/5.0 (OM terminal)", Accept: "text/html" }, signal: AbortSignal.timeout(12_000) }).catch(() => null);
    if (!r?.ok) continue;
    const html = await r.text();
    const re = /\/account\/([1-9A-HJ-NP-Za-km-z]{32,44})["'][^>]*>([\s\S]{0,400}?)<\/a>/g;
    for (let m = re.exec(html); m; m = re.exec(html)) {
      const text = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const name = text && !ADDR.test(text) ? text.slice(0, 40) : null;
      if (!out.has(m[1]) || (!out.get(m[1]) && name)) out.set(m[1], name);
    }
    // Repli : adresses seules si le format des liens change
    if (out.size === 0) for (const a of html.match(/\/account\/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []) out.set(a.slice(9), null);
  }
  return [...out.entries()].map(([address, name]) => ({ address, name })).slice(0, 1000);
}

export async function GET(req: Request) {
  { const lim = await limited(req, "kols", 60); if (lim) return lim; }
  if (mem && Date.now() - mem.at < 10 * 60_000) return NextResponse.json({ wallets: mem.list });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const { data } = await db.from("kol_wallets").select("address, name, updated_at").limit(2000);
  let list = ((data ?? []) as { address: string; name: string | null; updated_at: string }[]);
  const newest = list.reduce((m, x) => Math.max(m, new Date(x.updated_at).getTime()), 0);
  if (Date.now() - newest > REFRESH_MS) {
    const fresh = await fromKolscan().catch(() => []);
    if (fresh.length) {
      const now = new Date().toISOString();
      await db.from("kol_wallets").upsert(fresh.map((f) => ({ ...f, source: "kolscan", updated_at: now })), { onConflict: "address", ignoreDuplicates: false }).then(() => {}, () => {});
      const byAddr = new Map(list.map((x) => [x.address, x]));
      for (const f of fresh) byAddr.set(f.address, { ...f, name: f.name ?? byAddr.get(f.address)?.name ?? null, updated_at: now });
      list = [...byAddr.values()];
    }
  }
  mem = { at: Date.now(), list: list.map(({ address, name }) => ({ address, name })) };
  return NextResponse.json({ wallets: mem.list });
}
