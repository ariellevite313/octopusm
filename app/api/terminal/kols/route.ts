/**
 * GET /api/terminal/kols : wallets de KOL Solana (adresse et nom) pour le filtre « KOL » de l'activité.
 * Avec leur photo de profil et leur compte X quand kolscan les donne.
 * La liste vient du classement public de kolscan.io, relu au plus toutes les 12 h et gardée en base (kol_wallets).
 * Si kolscan ne répond pas, la dernière liste connue est renvoyée.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { limited } from "@/lib/limit";

export const dynamic = "force-dynamic";
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const REFRESH_MS = 12 * 3600_000;
type Kol = { address: string; name: string | null; image: string | null; twitter: string | null };
let mem: { at: number; list: Kol[] } | null = null;
const IMG = /^https:\/\/[a-z0-9.-]*(pump\.fun|kolscan\.io|pbs\.twimg\.com)\//;

/** Lit la page du classement : liens /account/<adresse> et le nom affiché juste avant ou dans le lien. */
async function fromKolscan(): Promise<Kol[]> {
  const out = new Map<string, Kol>();
  for (const period of ["", "?timeframe=7", "?timeframe=30"]) {
    const r = await fetch(`https://kolscan.io/leaderboard${period}`, { headers: { "User-Agent": "Mozilla/5.0 (OM terminal)", Accept: "text/html" }, signal: AbortSignal.timeout(12_000) }).catch(() => null);
    if (!r?.ok) continue;
    const html = await r.text();
    // <a href="/account/<adresse>?timeframe=1"><img alt="pfp" src="…"/>…<h1>Nom</h1></a><a href="https://x.com/…">
    const re = /\/account\/([1-9A-HJ-NP-Za-km-z]{32,44})(?:\?[^"']*)?["'][^>]*>([\s\S]{0,1200}?)<\/a>([\s\S]{0,600})/g;
    for (let m = re.exec(html); m; m = re.exec(html)) {
      const inner = m[2];
      const text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const name = text && !ADDR.test(text) ? text.slice(0, 40) : null;
      const src = /<img[^>]*alt="pfp"[^>]*src="([^"]+)"/.exec(inner)?.[1] ?? null;
      const image = src && IMG.test(src) ? src : null;
      const tw = /href="https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})"/.exec(m[3])?.[1] ?? null;
      const prev = out.get(m[1]);
      out.set(m[1], { address: m[1], name: prev?.name ?? name, image: prev?.image ?? image, twitter: prev?.twitter ?? tw });
    }
    // Repli : adresses seules si le format des liens change
    if (out.size === 0) for (const a of html.match(/\/account\/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []) out.set(a.slice(9), { address: a.slice(9), name: null, image: null, twitter: null });
  }
  return [...out.values()].slice(0, 1000);
}

export async function GET(req: Request) {
  { const lim = await limited(req, "kols", 60); if (lim) return lim; }
  if (mem && Date.now() - mem.at < 10 * 60_000) return NextResponse.json({ wallets: mem.list });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  let { data, error } = await db.from("kol_wallets").select("address, name, image, twitter, updated_at").limit(2000);
  // Colonnes image et twitter pas encore créées : lecture sans elles
  if (error) ({ data } = await db.from("kol_wallets").select("address, name, updated_at").limit(2000));
  let list = ((data ?? []) as (Kol & { updated_at: string })[]).map((x) => ({ ...x, image: x.image ?? null, twitter: x.twitter ?? null }));
  const newest = list.reduce((m, x) => Math.max(m, new Date(x.updated_at).getTime()), 0);
  const noImages = list.length > 0 && !list.some((x) => x.image);
  if (Date.now() - newest > REFRESH_MS || (noImages && !mem)) {
    const fresh = await fromKolscan().catch(() => []);
    if (fresh.length) {
      const now = new Date().toISOString();
      const up = await db.from("kol_wallets").upsert(fresh.map((f) => ({ ...f, source: "kolscan", updated_at: now })), { onConflict: "address", ignoreDuplicates: false });
      if (up?.error) await db.from("kol_wallets").upsert(fresh.map(({ address, name }) => ({ address, name, source: "kolscan", updated_at: now })), { onConflict: "address", ignoreDuplicates: false }).then(() => {}, () => {});
      const byAddr = new Map(list.map((x) => [x.address, x]));
      for (const f of fresh) { const o = byAddr.get(f.address); byAddr.set(f.address, { ...f, name: f.name ?? o?.name ?? null, image: f.image ?? o?.image ?? null, twitter: f.twitter ?? o?.twitter ?? null, updated_at: now }); }
      list = [...byAddr.values()];
    }
  }
  mem = { at: Date.now(), list: list.map(({ address, name, image, twitter }) => ({ address, name, image, twitter })) };
  return NextResponse.json({ wallets: mem.list });
}
