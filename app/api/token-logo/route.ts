/**
 * GET /api/token-logo?chain=ink&a=0x… : logo d'un token que les listes n'ont pas donné (voir lib/token-logo-find.ts).
 * Image réduite en WebP, gardée sur le disque du serveur ; 404 si aucune source ne l'a (la page montre alors la première lettre).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { limited } from "@/lib/limit";
import { findTokenLogo, LOGO_CHAINS } from "@/lib/token-logo-find";

export const dynamic = "force-dynamic";
const DIR = path.join(tmpdir(), "om-token-logos");
const none = new Map<string, number>();
/** Recherche interrompue (une source ne répondait pas) : à refaire vite */
const soon = new Set<string>();
const pending = new Map<string, Promise<Buffer | null>>();

async function load(chain: string, token: string, file: string): Promise<Buffer | null> {
  const m = await findTokenLogo(chain, token);
  if (!m) return null;
  const out = await sharp(m.bytes, { limitInputPixels: 40_000_000 }).rotate().resize(192, 192, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer().catch(() => null);
  if (out) {
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    await mkdir(DIR, { recursive: true }).then(() => writeFile(tmp, out)).then(() => rename(tmp, file)).catch(() => {});
  }
  return out;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const chain = q.get("chain") ?? "", raw = q.get("a") ?? "";
  if (!LOGO_CHAINS.has(chain) || !(chain === "solana" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ : /^0x[0-9a-fA-F]{40}$/).test(raw)) return new NextResponse(null, { status: 400 });
  const token = chain === "solana" ? raw : raw.toLowerCase();
  const key = `${chain}:${token}`;
  const miss = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  const file = path.join(DIR, `${createHash("sha256").update(key).digest("hex")}.webp`);
  let img: Buffer | null = await readFile(file).catch(() => null);
  if (!img) {
    if ((none.get(key) ?? 0) > Date.now()) return miss();
    // Seules les recherches sont limitées : une image déjà trouvée sort tout de suite
    { const lim = await limited(req, "token-logo", 240); if (lim) return lim; }
    // Une seule recherche à la fois par token, même si cent personnes ouvrent la liste
    let p = pending.get(key);
    if (!p) {
      if (pending.size > 40) return new NextResponse(null, { status: 503, headers: { "Retry-After": "5" } });
      p = load(chain, token, file).catch(() => { soon.add(key); return null; }).finally(() => pending.delete(key));
      pending.set(key, p);
    }
    img = await p;
    if (!img) {
      none.set(key, Date.now() + (soon.delete(key) ? 60_000 : 10 * 60_000));
      if (none.size > 5000) none.delete(none.keys().next().value as string);
      return miss();
    }
  }
  return new NextResponse(new Uint8Array(img), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800", "X-Content-Type-Options": "nosniff" } });
}
