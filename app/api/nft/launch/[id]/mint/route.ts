/**
 * POST /api/nft/launch/[id]/mint (multipart) : le créateur ajoute des NFT à sa collection, jusqu'au nombre maximum.
 *  - mode "each"   : jusqu'à 10 images (files), chacune avec son nom, son numéro de série et ses caractéristiques (items, JSON)
 *  - mode "copies" : une image (file) copiée en `count` NFT (10 au plus), numérotés à la suite
 * Chaque NFT compte dans le maximum (places réservées avant de préparer). Renvoie { items: [{ id, tx, mint }] } :
 * une transaction par NFT, à faire signer (toutes d'un coup) puis à envoyer à /api/nft/tx.
 */
import { Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { createV1 } from "@metaplex-foundation/mpl-core";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { limited } from "@/lib/limit";
import { isBanned } from "@/lib/moderation";
import { solanaConnection } from "@/lib/solana/rpc";
import { makeTx } from "@/lib/nft/market";
import { fail, isMint, nftDb, solanaSession } from "@/lib/nft/server";
import { checkImage, checkText, cleanText, extOf, putMedia, toWeb3, umiCtx } from "@/lib/nft/build";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
type Attr = { trait_type: string; value: string };
type Item = { name: string; serial: number | null; attributes: Attr[] };

const cleanAttrs = (v: unknown): Attr[] => (Array.isArray(v) ? v : []).slice(0, 20)
  .map((a) => ({ trait_type: cleanText((a as Attr)?.trait_type, 32), value: cleanText((a as Attr)?.value, 64) }))
  .filter((a) => a.trait_type && a.value);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try { return await mint(req, (await params).id); }
  catch (e) { console.error("[nft-launch-mint]", e instanceof Error ? e.message : e); return fail("Could not prepare your NFTs right now", 500); }
}

async function mint(req: Request, collection: string) {
  { const lim = await limited(req, "nft-launch-mint", 30, 3600_000); if (lim) return lim; }
  if (!isMint(collection)) return fail("Invalid collection");
  const s = await solanaSession();
  if ("error" in s) return s.error;
  if (await isBanned(s.wallet, true)) return fail("This account is suspended", 403);
  const db = nftDb();
  const { data: launch } = await db.from("nft_launches").select("collection, creator, name, max_supply, minted, reserved, royalty_bps").eq("collection", collection).maybeSingle();
  if (!launch) return fail("Collection not found", 404);
  if (launch.creator !== s.wallet) return fail("Only the creator can add NFTs to this collection", 403);

  const form = await req.formData().catch(() => null);
  const mode = form?.get("mode") === "copies" ? "copies" : "each";
  let files: File[] = [];
  let items: Item[] = [];
  if (mode === "copies") {
    const count = Math.floor(Number(form?.get("count") ?? 0));
    if (!Number.isFinite(count) || count < 1 || count > 10) return fail("Choose between 1 and 10 copies");
    const f = form?.get("file") as File | null;
    if (!f) return fail("Add an image");
    files = [f];
    const name = cleanText(form?.get("name"), 28) || launch.name;
    let attrs: Attr[] = [];
    try { attrs = cleanAttrs(JSON.parse(String(form?.get("attributes") ?? "[]"))); } catch { /* sans caractéristiques */ }
    items = Array.from({ length: count }, () => ({ name, serial: null, attributes: attrs }));
  } else {
    files = (form?.getAll("files") ?? []).filter((x): x is File => x instanceof File).slice(0, 10);
    if (!files.length) return fail("Add at least one image");
    let raw: unknown[] = [];
    try { raw = JSON.parse(String(form?.get("items") ?? "[]")); } catch { /* vide */ }
    items = files.map((_, i) => {
      const it = (raw[i] ?? {}) as { name?: unknown; serial?: unknown; attributes?: unknown };
      const n = Math.floor(Number(it.serial));
      return { name: cleanText(it.name, 28) || launch.name, serial: Number.isFinite(n) && n >= 1 ? n : null, attributes: cleanAttrs(it.attributes) };
    });
  }
  const n = items.length;
  if (launch.minted + launch.reserved + n > launch.max_supply) {
    const left = Math.max(0, launch.max_supply - launch.minted - launch.reserved);
    return fail(left ? `Only ${left} NFTs left in this collection` : "This collection is complete", 409);
  }
  const t = await checkText(items.map((it) => `${it.name} ${it.attributes.map((a) => `${a.trait_type} ${a.value}`).join(" ")}`).join("\n"));
  if (t) return fail(t);
  const imgs: { bytes: Uint8Array; type: string }[] = [];
  for (const f of files) {
    const c = await checkImage(f);
    if ("error" in c) return fail(c.error, c.status ?? 400);
    imgs.push(c);
  }

  // Numéros de série : ceux choisis (libres et dans la limite), sinon les plus petits encore libres
  const { data: usedRows } = await db.from("nft_created").select("serial").eq("collection", collection).not("serial", "is", null).limit(10000);
  const { data: pend } = await db.from("nft_pending").select("payload").eq("kind", "mint").eq("wallet", s.wallet).filter("payload->>collection", "eq", collection).filter("payload->applied", "is", null).limit(200);
  const used = new Set<number>([...((usedRows ?? []) as { serial: number }[]).map((r) => r.serial), ...((pend ?? []) as { payload: { serial?: number } }[]).map((r) => Number(r.payload?.serial)).filter(Boolean)]);
  for (const it of items) {
    if (it.serial == null) continue;
    if (it.serial > launch.max_supply) return fail(`Serial numbers go from 1 to ${launch.max_supply}`);
    if (used.has(it.serial)) return fail(`Serial #${it.serial} is already taken`);
    used.add(it.serial);
  }
  let next = 1;
  for (const it of items) {
    if (it.serial != null) continue;
    while (used.has(next)) next++;
    it.serial = next; used.add(next);
  }

  // Réserve les places (refusé si quelqu'un d'autre a pris les dernières entre-temps)
  const { data: ok } = await db.rpc("nft_launch_reserve", { p_collection: collection, p_creator: s.wallet, p_n: n });
  if (ok !== true) return fail("This collection is complete", 409);

  const out: { id: string; tx: string; mint: string; serial: number }[] = [];
  let prepared = 0;
  try {
    const base = `${s.wallet}/c/${collection}`;
    const urls: string[] = [];
    for (const im of imgs) {
      const u = await putMedia(db, `${base}/${randomUUID()}.${extOf(im.type)}`, im.bytes, im.type);
      if (!u) throw new Error("upload");
      urls.push(u);
    }
    const conn = solanaConnection();
    const { ctx, user, me } = umiCtx(s.wallet);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      const image = urls[mode === "copies" ? 0 : i], type = imgs[mode === "copies" ? 0 : i].type;
      const asset = Keypair.generate();
      const id = asset.publicKey.toBase58();
      const name = `${it.name} #${it.serial}`.slice(0, 32);
      const attributes = [...it.attributes, { trait_type: "Serial", value: String(it.serial) }];
      const meta = { name, symbol: "", description: "", image, external_url: `https://omdot.fun/nft/${id}`, seller_fee_basis_points: launch.royalty_bps, attributes, collection: { name: launch.name, key: collection }, properties: { files: [{ uri: image, type }], category: "image", creators: [{ address: s.wallet, share: 100 }] } };
      const uri = await putMedia(db, `${base}/${id}.json`, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
      if (!uri) throw new Error("upload");
      const built = createV1(ctx, { asset: createNoopSigner(umiKey(id)), collection: umiKey(collection), authority: user, payer: user, owner: me, name, uri }).getInstructions();
      const tx = await makeTx(conn, new PublicKey(s.wallet), toWeb3(built));
      const { data: p, error } = await db.from("nft_pending").insert({
        kind: "mint", wallet: s.wallet, mint: id,
        payload: { name, image, uri, royaltyBps: launch.royalty_bps, collection, serial: it.serial, attributes, assetSecret: bs58.encode(asset.secretKey), lastValidBlockHeight: tx.lastValidBlockHeight },
        tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
      }).select("id, tx").single();
      if (error || !p) throw new Error("pending");
      out.push({ id: p.id, tx: p.tx, mint: id, serial: it.serial! });
      prepared++;
    }
  } catch {
    // Les places non préparées sont rendues ; celles déjà préparées seront rendues par le ménage si elles ne sont pas signées
    for (let k = prepared; k < n; k++) await db.rpc("nft_launch_settle", { p_collection: collection, p_ok: false });
    if (!out.length) return fail("Could not prepare your NFTs right now", 500);
  }
  return NextResponse.json({ items: out });
}
