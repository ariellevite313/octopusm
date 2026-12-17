/** Aides pour préparer les transactions de création (NFT, collection) : contrôle des images, envoi au stockage, instructions Core. */
import "server-only";
import { ComputeBudgetProgram, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { createNoopSigner, publicKey as umiKey } from "@metaplex-foundation/umi";
import { sniffImage, moderateImage, moderateText, moderationDown } from "@/lib/moderation";

export const NFT_MAX_FILE = 8 * 1024 * 1024;
export const NFT_MAX_SUPPLY = 10_000;
export const cleanText = (v: unknown, max: number, lines = false) =>
  String(v ?? "").replace(lines ? /[\u0000-\u0008\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);

/** Contexte minimal pour les constructeurs Metaplex : le wallet paie et signe, rien n'est envoyé d'ici. */
export function umiCtx(wallet: string) {
  const user = createNoopSigner(umiKey(wallet));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctx: any = { programs: { getPublicKey: (_n: string, f: string) => umiKey(f) }, identity: user, payer: user };
  return { ctx, user, me: umiKey(wallet) };
}

/** Instructions Umi → web3.js, précédées des frais de calcul. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toWeb3(built: any[], units = 200_000): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...built.map((ix: any) => new TransactionInstruction({ programId: new PublicKey(ix.programId), keys: ix.keys.map((k: any) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })), data: Buffer.from(ix.data) })),
  ];
}

/** Vérifie une image (type réel, taille, contenu). Renvoie ses octets et son type, ou un message d'erreur. */
export async function checkImage(file: File | null): Promise<{ bytes: Uint8Array; type: string } | { error: string; status?: number }> {
  if (!file) return { error: "Add an image" };
  if (file.size > NFT_MAX_FILE) return { error: "File too large. Max 8MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) return { error: "Use a JPG, PNG, WEBP or GIF image" };
  const mi = await moderateImage(bytes.buffer as ArrayBuffer, type);
  if (mi === "blocked") return { error: "This image goes against our rules" };
  if (moderationDown(mi)) return { error: "We could not check this image right now, please try again in a moment", status: 503 };
  return { bytes, type };
}

/** Vérifie un texte public (nom, description, caractéristiques). */
export async function checkText(text: string): Promise<string | null> {
  if (!text.trim()) return null;
  const mt = await moderateText(text);
  if (mt === "blocked") return "This text goes against our rules";
  if (moderationDown(mt)) return "We could not check this text right now, please try again in a moment";
  return null;
}

/** Envoie un fichier dans le stockage public des NFT et renvoie son adresse. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function putMedia(db: any, path: string, bytes: Uint8Array, type: string): Promise<string | null> {
  const up = await db.storage.from("nft-media").upload(path, bytes, { contentType: type, upsert: false, cacheControl: "31536000" });
  if (up.error) return null;
  return db.storage.from("nft-media").getPublicUrl(path).data.publicUrl as string;
}
export const extOf = (type: string) => type.split("/")[1].replace("jpeg", "jpg");
