/**
 * Images et métadonnées IPFS. ipfs.io, dweb.link, w3s.link et nftstorage.link ne servent plus les fichiers directement (429),
 * donc tout lien IPFS est relu par les passerelles qui répondent encore.
 */
const GATEWAYS = ["https://ipfs.filebase.io/ipfs/", "https://gateway.pinata.cloud/ipfs/", "https://4everland.io/ipfs/"];
const CID = "(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,80})";
const PATH = "((?:/[A-Za-z0-9._~%@()+, -]{1,120}){0,4})";

/** « cid/chemin » d'un lien IPFS (ipfs://…, passerelle, sous-domaine ou CID seul), ou null. */
export function ipfsPath(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s || s.length > 600) return null;
  const m = s.match(new RegExp(`^(?:ipfs://(?:ipfs/)?|https?://[^/?#]+/ipfs/)?${CID}${PATH}/?(?:[?#].*)?$`))
    ?? s.match(new RegExp(`^https?://${CID}\\.ipfs\\.[a-z0-9.-]+${PATH}/?(?:[?#].*)?$`));
  if (!m || (m[2] ?? "").includes("..")) return null;
  return m[1] + (m[2] ?? "");
}

/** Adresses à essayer pour un lien : les passerelles si c'est de l'IPFS, sinon le lien lui-même. */
export function mediaUrls(raw: string): string[] {
  const p = ipfsPath(raw);
  if (p) return GATEWAYS.map((g) => g + p);
  if (/^ar:\/\/[\w-]{43}/.test(raw)) return [`https://arweave.net/${raw.slice(5)}`];
  return /^https?:\/\//.test(raw) ? [raw] : [];
}
