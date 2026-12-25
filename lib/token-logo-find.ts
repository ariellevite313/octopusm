/**
 * Logo d'un token sur n'importe quel réseau, cherché source par source jusqu'à en trouver un :
 * DexScreener, GeckoTerminal (qui reprend CoinGecko), Jupiter (Solana), puis le contrat du token lui-même (EVM).
 * On ne cherche jamais par nom ou symbole : un faux « USDC » ne doit pas recevoir le logo du vrai.
 */
import { createPublicClient, http, parseAbi } from "viem";
import { arc } from "@/lib/arc-chain";
import { EVM_CHAINS, isEvmChain } from "@/lib/swap/evm";
import { readMedia, type Media } from "@/lib/safe-media";

const DS: Record<string, string> = { solana: "solana", arc: "arc", base: "base", bnb: "bsc", hyperliquid: "hyperevm", ethereum: "ethereum", arbitrum: "arbitrum", polygon: "polygon", avalanche: "avalanche", ink: "ink", robinhood: "robinhood" };
const GT: Record<string, string> = { solana: "solana", arc: "arc", base: "base", bnb: "bsc", hyperliquid: "hyperevm", ethereum: "eth", arbitrum: "arbitrum", polygon: "polygon_pos", avalanche: "avax", ink: "ink", elysium: "elysium", robinhood: "robinhood" };
export const LOGO_CHAINS = new Set(Object.keys(GT));

/** Fonctions où les plateformes de lancement rangent l'image ou les métadonnées d'un token. */
const GETTERS = ["contractURI", "metadataURI", "tokenURI", "logoURI", "logoURL", "logoUrl", "logo", "imageURI", "imageURL", "imageUrl", "image", "tokenImage", "tokenLogo", "iconURL", "icon", "metadata"] as const;
const ABI = parseAbi(GETTERS.map((g) => `function ${g}() view returns (string)`));
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

const get = async <T,>(url: string): Promise<T | null> => {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store" }).catch(() => null);
  return r?.ok ? ((await r.json().catch(() => null)) as T | null) : null;
};
/**
 * GeckoTerminal limite fort le nombre d'appels : les tokens demandés au même moment partent dans un seul (30 adresses au plus).
 * undefined : pas de réponse (à redemander bientôt) ; null : réponse sans image.
 */
type Wait = { token: string; done: (v: string | null | undefined) => void };
const queues = new Map<string, Wait[]>();
function gtLogo(chain: string, token: string): Promise<string | null | undefined> {
  if (!GT[chain]) return Promise.resolve(null);
  return new Promise((done) => {
    const q = queues.get(chain);
    if (q) { q.push({ token, done }); return; }
    const mine: Wait[] = [{ token, done }];
    queues.set(chain, mine);
    setTimeout(async () => {
      queues.delete(chain);
      for (let i = 0; i < mine.length; i += 30) {
        const part = mine.slice(i, i + 30);
        const url = `https://api.geckoterminal.com/api/v2/networks/${GT[chain]}/tokens/multi/${[...new Set(part.map((p) => p.token))].join(",")}`;
        type R = { data?: { attributes?: { address?: string; image_url?: string } }[] };
        let j = await get<R>(url);
        if (!j) { await new Promise((r) => setTimeout(r, 2500)); j = await get<R>(url); }
        const by = new Map((j?.data ?? []).map((d) => [d.attributes?.address?.toLowerCase(), d.attributes?.image_url]));
        for (const p of part) p.done(j ? by.get(p.token.toLowerCase()) ?? null : undefined);
      }
    }, 150);
  });
}
const https = (u: unknown): u is string => typeof u === "string" && /^https:\/\//.test(u) && !/missing/.test(u);

/** Image contenue dans un fichier de métadonnées JSON. */
export function imageOf(j: unknown): string | null {
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>, p = (o.properties ?? {}) as Record<string, unknown>;
  for (const v of [o.image, o.image_url, o.imageUrl, o.imageURI, o.logo, o.logoURI, o.icon, p.image]) if (typeof v === "string" && v.trim()) return v.trim();
  return null;
}

/** Texte rendu par un contrat → image : lien direct, métadonnées, ou données intégrées. */
export async function resolveImage(value: string, depth = 0): Promise<Media | null> {
  const v = value.trim();
  if (!v || v.length > 400_000 || depth > 2) return null;
  const data = v.match(/^data:([\w.+/-]+)(?:;[\w=-]+)*?(;base64)?,([\s\S]*)$/);
  if (data) {
    let bytes: Buffer;
    try { bytes = data[2] ? Buffer.from(data[3], "base64") : Buffer.from(decodeURIComponent(data[3])); } catch { return null; }
    if (data[1].startsWith("image/")) return { type: data[1], bytes };
    return fromJson(bytes.toString("utf8"), depth);
  }
  if (v.startsWith("{")) return fromJson(v, depth);
  const m = await readMedia(v, { timeoutMs: 9000 });
  if (!m) return null;
  if (m.type.startsWith("image/")) return m;
  return m.bytes.length < 400_000 ? fromJson(m.bytes.toString("utf8"), depth) : null;
}
async function fromJson(s: string, depth: number): Promise<Media | null> {
  let j: unknown;
  try { j = JSON.parse(s); } catch { return null; }
  const img = imageOf(j);
  return img ? resolveImage(img, depth + 1) : null;
}

async function fromContract(chain: string, token: string): Promise<Media | null> {
  const rpc = chain === "arc" ? arc.rpcUrls.default.http[0] : isEvmChain(chain) ? EVM_CHAINS[chain].rpc : null;
  if (!rpc) return null;
  const client = createPublicClient({ transport: http(rpc, { timeout: 8000, retryCount: 2 }) });
  const res = await client.multicall({ multicallAddress: MULTICALL, allowFailure: true, contracts: GETTERS.map((g) => ({ address: token as `0x${string}`, abi: ABI, functionName: g })) }).catch(() => []);
  const seen = new Set<string>();
  for (const r of res) {
    if (r.status !== "success" || typeof r.result !== "string" || !r.result.trim() || seen.has(r.result)) continue;
    seen.add(r.result);
    const m = await resolveImage(r.result).catch(() => null);
    if (m) return m;
  }
  return null;
}

export async function findTokenLogo(chain: string, token: string): Promise<Media | null> {
  const evm = token.startsWith("0x");
  const [ds, gt, jup] = await Promise.all([
    DS[chain] ? get<{ baseToken?: { address?: string }; info?: { imageUrl?: string } }[]>(`https://api.dexscreener.com/tokens/v1/${DS[chain]}/${token}`) : null,
    gtLogo(chain, token),
    evm ? null : import("@/lib/bags").then((b) => b.jupTokens([token])).then((m) => m.get(token)?.icon ?? null).catch(() => null),
  ]);
  const links = [
    (Array.isArray(ds) ? ds : []).find((p) => p.baseToken?.address?.toLowerCase() === token.toLowerCase() && https(p.info?.imageUrl))?.info?.imageUrl,
    gt, jup,
  ].filter(https);
  for (const l of links) {
    const m = await readMedia(l, { accept: "image/*" });
    if (m?.type.startsWith("image/")) return m;
  }
  const own = evm ? await fromContract(chain, token) : null;
  // Une source n'a pas répondu : on ne peut pas conclure « pas de logo »
  if (!own && gt === undefined) throw new Error("source unavailable");
  return own;
}
