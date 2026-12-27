import "server-only";
import { createPublicClient, http, parseAbi, recoverMessageAddress, type Hex } from "viem";
import { randomInt } from "crypto";
import { arc } from "@/lib/arc-chain";
import { AIDO_SOCIAL, CODE_ALPHABET, parseAidoMessage } from "@/lib/aido-link";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
export type LinkResult = { ok: true; aido_address: string; aido_handle: string } | { ok: false; status: number; error: string };
const SOC_ABI = parseAbi(["function profileOf(address u) view returns (string handle, address vault, uint64 joined, uint64 bioBlock, uint64 avatarBlock, bytes32 avatarHash, uint256 nFollowers, uint256 nFollowing, uint256 nPosts, uint8 badge)"]);

/** Pseudo du profil Aido de ce wallet (null s'il n'a pas de profil ; undefined si Arc ne répond pas). */
export async function aidoHandle(address: string): Promise<string | null | undefined> {
  try {
    const c = createPublicClient({ chain: arc, transport: http("https://rpc.mainnet.arc.io") });
    const p = await c.readContract({ address: AIDO_SOCIAL, abi: SOC_ABI, functionName: "profileOf", args: [address as Hex] });
    return p[0] ? String(p[0]).slice(0, 40) : null;
  } catch { return undefined; }
}

export const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

/** Enregistre le lien. Le propriétaire du wallet Aido vient de prouver qu'il le contrôle : un ancien lien vers un autre compte OM est remplacé. */
export async function saveLink(db: Db, wallet: string, aido: string, proof: { message: string; signature: string }): Promise<LinkResult> {
  const handle = await aidoHandle(aido);
  if (handle === undefined) return { ok: false, status: 503, error: "Could not reach Arc right now, try again" };
  if (handle === null) return { ok: false, status: 400, error: "No Aido profile for this wallet. Create your profile in Aido first." };
  const { error: e1 } = await db.from("aido_links").delete().eq("aido_address", aido).neq("wallet", wallet);
  const { error } = e1 ? { error: e1 } : await db.from("aido_links").upsert({ wallet, aido_address: aido, aido_handle: handle, ...proof, linked_at: new Date().toISOString() }, { onConflict: "wallet" });
  if (error) { console.error("[aido-link]", error.message); return { ok: false, status: 500, error: "Could not save the link" }; }
  return { ok: true, aido_address: aido, aido_handle: handle };
}

/** Vérifie le message signé par le wallet Aido pour ce compte OM, puis enregistre le lien. */
export async function linkSigned(db: Db, wallet: string, message: unknown, signature: unknown): Promise<LinkResult> {
  if (typeof message !== "string" || message.length > 400 || typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) return { ok: false, status: 400, error: "Missing signature" };
  const p = parseAidoMessage(message, wallet);
  if ("error" in p) return { ok: false, status: 400, error: p.error };
  const signer = await recoverMessageAddress({ message, signature: signature as Hex }).catch(() => null);
  if (!signer || signer.toLowerCase() !== p.aido) return { ok: false, status: 400, error: "The signature does not match this Aido wallet" };
  return saveLink(db, wallet, p.aido, { message, signature });
}
