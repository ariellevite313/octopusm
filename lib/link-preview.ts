/**
 * Aperçu d'un lien (titre, description, image, nom du site) lu dans les balises Open Graph de la page.
 * Protégé contre le SSRF : http(s) seulement, pas d'adresse interne (vérifiée à chaque redirection), 3 redirections au plus,
 * 4 s et 600 Ko au plus. Gardé 6 h en mémoire.
 */
import net from "node:net";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import { privateIp, safeLookup } from "@/lib/mcp/fetch-image";
import { checkLinkDeep } from "@/lib/link-safety-server";

export type LinkPreview = { url: string; host: string; title: string | null; description: string | null; image: string | null; site: string | null };

const cache = new Map<string, { at: number; v: LinkPreview | null }>();
const TTL = 6 * 3_600_000, MAX_BYTES = 600_000;

export async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.hostname === "localhost" || net.isIP(u.hostname)) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  try {
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => privateIp(a.address))) return null;
  } catch { return null; }
  return u;
}

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", icirc: "î", iuml: "ï", euml: "ë", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", mdash: "-", ndash: "-", laquo: "«", raquo: "»", middot: "·", copy: "©", reg: "®", trade: "™" };
const cp = (n: number) => (Number.isFinite(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "");
/** Décode les entités HTML (décimales, hexadécimales comme &#x442; de Facebook, nommées), même doublement encodées (&amp;#x442;) */
/**
 * GET vers une adresse déjà passée par safeUrl, avec l'adresse IP revérifiée au moment de la connexion
 * (sinon un nom qui change d'IP entre la vérification et la requête, « DNS rebinding », atteint le réseau interne).
 * Aucune redirection suivie : l'appelant repasse chaque « Location » par safeUrl.
 */
export function pinnedFetch(u: URL, o: { headers?: Record<string, string>; timeoutMs?: number } = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === "https:" ? httpsRequest : httpRequest)(u, { method: "GET", headers: o.headers, lookup: safeLookup as never, timeout: o.timeoutMs ?? 8000 }, (res) => {
      const status = res.statusCode ?? 0;
      if (status < 200 || status > 599) { res.destroy(); return reject(new Error("bad status")); }
      const h = new Headers();
      for (const [k, v] of Object.entries(res.headers)) if (v != null) h.set(k, Array.isArray(v) ? v.join(", ") : String(v));
      const empty = status === 204 || status === 205 || status === 304;
      if (empty) res.resume();
      resolve(new Response(empty ? null : (Readable.toWeb(res) as unknown as ReadableStream), { status, headers: h }));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

export const decode = (s: string) => {
  let out = s;
  for (let i = 0; i < 3 && /&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(out); i++) {
    out = out.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? cp(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) || m : NAMED[e.toLowerCase()] ?? m));
  }
  return out.replace(/\s+/g, " ").trim();
};

/** Valeur d'une balise <meta property|name="key" content="..."> (dans n'importe quel ordre d'attributs) */
export function metaOf(html: string, keys: string[]): string | null {
  for (const k of keys) {
    const esc = k.replace(/[.:]/g, (c) => `\\${c}`);
    const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]*content=["']([^"']*)["']`, "i"))
      ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc}["']`, "i"));
    if (a?.[1]?.trim()) return decode(a[1]);
  }
  return null;
}

export function parsePreview(html: string, url: URL): LinkPreview {
  const title = metaOf(html, ["og:title", "twitter:title"]) ?? (html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)![1]) : null);
  let image = metaOf(html, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]);
  try { image = image ? new URL(image, url).toString() : null; } catch { image = null; }
  if (image && !/^https:\/\//.test(image)) image = null;
  return {
    url: url.toString(),
    host: url.hostname.replace(/^www\./, ""),
    title: title?.slice(0, 200) || null,
    description: metaOf(html, ["og:description", "twitter:description", "description"])?.slice(0, 300) || null,
    image,
    site: metaOf(html, ["og:site_name"])?.slice(0, 80) || null,
  };
}

export async function getLinkPreview(raw: string): Promise<LinkPreview | null> {
  // Lien dangereux : pas d'aperçu (ni visite du serveur)
  if ((await checkLinkDeep(raw)).level === "block") return null;
  const hit = cache.get(raw);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let v: LinkPreview | null = null;
  try {
    let u = await safeUrl(raw);
    for (let hop = 0; u && hop <= 3; hop++) {
      const res = await pinnedFetch(u, { timeoutMs: 4000, headers: { "User-Agent": "Mozilla/5.0 (compatible; OMdotfunBot/1.0; +https://omdot.fun)", Accept: "text/html" } });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const loc = res.headers.get("location");
        u = loc ? await safeUrl(new URL(loc, u).toString()) : null;
        continue;
      }
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html") || !res.body) { await res.body?.cancel().catch(() => {}); break; }
      // Lecture limitée : seulement le début de la page (les balises sont dans <head>)
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value); size += value.length;
        if (new TextDecoder().decode(value).includes("</head>")) break;
      }
      await reader.cancel().catch(() => {});
      const html = new TextDecoder().decode(Buffer.concat(chunks));
      v = parsePreview(html, u);
      if (!v.title && !v.image) v = null;
      break;
    }
  } catch { v = null; }
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  cache.set(raw, { at: Date.now(), v });
  return v;
}
