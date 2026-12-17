/**
 * Image donnée par lien (outils MCP) : le serveur la télécharge lui-même.
 * Garde-fous : https seulement, pas d'adresse interne (localhost, réseau privé), pas de redirection,
 * 10 s maximum, taille limitée, type réel vérifié par les premiers octets.
 */
import { lookup } from "node:dns/promises";
import { lookup as lookupCb, type LookupAddress } from "node:dns";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { sniffImage } from "@/lib/moderation";
import { imageComplete } from "@/lib/image-check";

export class ImageUrlError extends Error {}

/** Adresse IPv6 en 16 octets (null si illisible). Gère « :: » et la fin en IPv4 (::ffff:1.2.3.4). */
function v6Bytes(ip: string): number[] | null {
  let v = ip.toLowerCase().split("%")[0];
  const m = v.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const p = m[2].split(".").map(Number);
    if (p.some((n) => n > 255)) return null;
    v = `${m[1]}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = v.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const groups = [...head, ...Array(fill).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    out.push(n >> 8, n & 255);
  }
  return out;
}

function privateV4(a: number, b: number): boolean {
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 0) || a >= 224;
}

/** Adresse interne, privée, réservée ou qui cache une adresse IPv4 privée (IPv4 dans IPv6, NAT64, 6to4). */
export function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return privateV4(a, b);
  }
  const x = v6Bytes(ip);
  if (!x) return true; // illisible : refusé
  const zero = (from: number, to: number) => x.slice(from, to).every((n) => n === 0);
  if (zero(0, 16) || (zero(0, 15) && x[15] === 1)) return true; // :: et ::1
  // ::ffff:a.b.c.d (IPv4 dans IPv6) et ::a.b.c.d (ancienne forme)
  if (zero(0, 10) && ((x[10] === 0xff && x[11] === 0xff) || (x[10] === 0 && x[11] === 0))) return privateV4(x[12], x[13]);
  // 64:ff9b::/96 (NAT64) : l'adresse IPv4 est à la fin
  if (x[0] === 0 && x[1] === 0x64 && x[2] === 0xff && x[3] === 0x9b) return privateV4(x[12], x[13]);
  // 2002::/16 (6to4) : l'adresse IPv4 suit
  if (x[0] === 0x20 && x[1] === 0x02) return privateV4(x[2], x[3]);
  if ((x[0] & 0xfe) === 0xfc) return true; // fc00::/7
  if (x[0] === 0xfe && (x[1] & 0xc0) === 0x80) return true; // fe80::/10
  if (x[0] === 0xfe && (x[1] & 0xc0) === 0xc0) return true; // fec0::/10
  if (x[0] === 0xff) return true; // multicast
  return false;
}

/** Résolution DNS qui refuse les adresses internes au moment même de la connexion (contre le « DNS rebinding »). */
export function safeLookup(host: string, opts: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  lookupCb(host, { ...opts, all: true }, (err, addrs) => {
    if (err) return cb(err, "");
    const list = addrs as LookupAddress[];
    if (!list.length || list.some((a) => privateIp(a.address))) return cb(Object.assign(new Error("host is not allowed"), { code: "EBLOCKED" }), "");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((opts as any).all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

/** Requête https vers une adresse publique, avec la connexion vérifiée (pas de redirection suivie). */
export function safeHttps(url: string, o: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number; maxBytes?: number } = {}): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const max = o.maxBytes ?? 1024 * 1024;
    const req = httpsRequest(url, { method: o.method ?? "GET", headers: o.headers, lookup: safeLookup as never, timeout: o.timeoutMs ?? 10_000 }, (res) => {
      const len = Number(res.headers["content-length"] ?? 0);
      if (len > max) { res.destroy(); return reject(Object.assign(new Error("too large"), { code: "ETOOBIG" })); }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > max) { res.destroy(); reject(Object.assign(new Error("too large"), { code: "ETOOBIG" })); return; }
        chunks.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (o.body) req.write(o.body);
    req.end();
  });
}

/** Adresse https publique (ni localhost, ni réseau privé) : sinon un message d'erreur. */
export async function publicHttpsError(url: string): Promise<string | null> {
  let u: URL;
  try { u = new URL(url); } catch { return "url is invalid"; }
  if (u.protocol !== "https:") return "url must start with https://";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return "url host is not allowed";
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) return "url host not found";
  if (addrs.some((a) => privateIp(a.address))) return "url host is not allowed";
  return null;
}

export async function fetchImage(url: string, maxBytes: number): Promise<{ buf: Buffer; mime: string }> {
  let u: URL;
  try { u = new URL(url); } catch { throw new ImageUrlError("image url is invalid"); }
  if (u.protocol !== "https:") throw new ImageUrlError("image url must start with https://");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new ImageUrlError("image url host is not allowed");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new ImageUrlError("image url host not found");
  if (addrs.some((a) => privateIp(a.address))) throw new ImageUrlError("image url host is not allowed");

  // La connexion revérifie l'adresse : un nom qui changerait d'IP entre-temps est refusé
  const res = await safeHttps(u.toString(), { headers: { "User-Agent": "OMdotfun-image-fetch" }, maxBytes, timeoutMs: 10_000 }).catch((e: { code?: string }) => {
    if (e?.code === "ETOOBIG") throw new ImageUrlError(`image is too large (max ${maxBytes / 1024 / 1024} MB)`);
    if (e?.code === "EBLOCKED") throw new ImageUrlError("image url host is not allowed");
    return null;
  });
  if (!res || res.status < 200 || res.status >= 300) throw new ImageUrlError("could not download the image");
  const buf = res.body;
  const mime = sniffImage(buf);
  if (!mime) throw new ImageUrlError("the link is not a PNG, JPEG, WebP or GIF image");
  if (!(await imageComplete(buf))) throw new ImageUrlError("the image at this link is incomplete or damaged");
  return { buf, mime };
}
