/**
 * GET /api/nft/explore : la vitrine du marché NFT d'OM (en haut de « À vendre »).
 *   collections : les collections qui ont des NFT en vente ou des ventes sur OM, avec prix plancher (SOL), nombre en vente,
 *                 volume 24 h et total, variation 24 h (prix moyen des ventes du jour comparé à la veille) et derniers prix
 *   sales       : les 12 dernières ventes
 * Les collections lancées sur OM (nft_launches) y sont aussi, même sans vente. Vide sinon : la vitrine n'apparaît pas.
 */
import { NextResponse } from "next/server";
import { nftDb } from "@/lib/nft/server";

export const dynamic = "force-dynamic";
type L = { collection: string | null; collection_name: string | null; price: number; currency: string; image: string | null };
type S = { collection: string | null; name: string | null; image: string | null; price: number; currency: string; buyer: string; mint: string; created_at: string };

let cache: { at: number; body: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 60_000) return NextResponse.json(cache.body);
  const db = nftDb();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [{ data: ls }, { data: ss }, { data: launches }] = await Promise.all([
    db.from("nft_listings").select("collection, collection_name, price, currency, image").eq("status", "active").limit(5000),
    db.from("nft_sales").select("collection, name, image, price, currency, buyer, mint, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(3000),
    db.from("nft_launches").select("collection, name, image, minted").gt("minted", 0).order("created_at", { ascending: false }).limit(40).then((r: unknown) => r, () => ({ data: [] })),
  ]);
  const listings = (ls ?? []) as L[], sales = (ss ?? []) as S[];
  type C = { id: string; name: string; image: string | null; floor: number | null; listed: number; vol24: number; volAll: number; today: number[]; yday: number[]; spark: number[] };
  const map = new Map<string, C>();
  const get = (id: string) => { let c = map.get(id); if (!c) { c = { id, name: "", image: null, floor: null, listed: 0, vol24: 0, volAll: 0, today: [], yday: [], spark: [] }; map.set(id, c); } return c; };
  for (const l of listings) {
    if (!l.collection) continue;
    const c = get(l.collection);
    if (l.collection_name && !c.name) c.name = l.collection_name;
    if (!c.image && l.image) c.image = l.image;
    c.listed++;
    if (l.currency === "SOL" && (c.floor == null || Number(l.price) < c.floor)) c.floor = Number(l.price);
  }
  // Collections lancées sur OM (avec au moins un NFT) : leur vrai nom et leur image
  for (const l of (launches ?? []) as { collection: string; name: string; image: string | null }[]) {
    const c = get(l.collection);
    c.name = l.name; c.image = l.image ?? c.image;
  }
  const now = Date.now();
  for (const s of sales) {
    if (!s.collection || s.currency !== "SOL") continue;
    const c = get(s.collection);
    if (!c.image && s.image) c.image = s.image;
    if (!c.name && s.name) c.name = s.name.replace(/\s*#\d+$/, "");
    const p = Number(s.price), age = now - Date.parse(s.created_at);
    c.volAll += p;
    if (age < 86400_000) { c.vol24 += p; c.today.push(p); } else if (age < 2 * 86400_000) c.yday.push(p);
    if (c.spark.length < 16) c.spark.push(p);
  }
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const collections = [...map.values()].filter((c) => c.name).map((c) => {
    const t = avg(c.today), y = avg(c.yday);
    return { id: c.id, name: c.name, image: c.image, floor: c.floor, listed: c.listed, vol24: Math.round(c.vol24 * 100) / 100, volAll: Math.round(c.volAll * 100) / 100, change24h: t && y ? ((t - y) / y) * 100 : null, spark: c.spark.reverse() };
  }).sort((a, b) => b.vol24 - a.vol24 || b.volAll - a.volAll || b.listed - a.listed).slice(0, 20);
  const body = {
    collections,
    sales: sales.slice(0, 12).map((s) => ({ mint: s.mint, name: s.name ?? "NFT", image: s.image, price: Number(s.price), currency: s.currency, buyer: s.buyer, time: Math.floor(Date.parse(s.created_at) / 1000) })),
  };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
