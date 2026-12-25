/** Lecture d'un fichier externe (serveur seulement) : adresses publiques, redirections revérifiées, taille et durée limitées. */
import { mediaUrls } from "@/lib/ipfs";
import { pinnedFetch, safeUrl } from "@/lib/link-preview";

export type Media = { type: string; bytes: Buffer };

async function one(raw: string, accept: string, max: number, timeoutMs: number): Promise<Media | null> {
  for (let hop = 0; hop < 4; hop++) {
    const u = await safeUrl(raw);
    if (!u) return null;
    // Connexion revérifiée (contre le DNS rebinding), chaque redirection repasse par safeUrl
    const r = await pinnedFetch(u, { timeoutMs, headers: { Accept: accept, "User-Agent": "Mozilla/5.0 (compatible; OMdotFun)" } });
    const drop = () => r.body?.cancel().catch(() => {});
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { await drop(); raw = new URL(r.headers.get("location")!, u).toString(); continue; }
    if (!r.ok || !r.body || Number(r.headers.get("content-length") ?? 0) > max) { await drop(); return null; }
    // Lecture limitée : un serveur peut mentir sur content-length ou envoyer au goutte à goutte
    const reader = r.body.getReader(), chunks: Uint8Array[] = [], end = Date.now() + timeoutMs;
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max || Date.now() > end) { await reader.cancel().catch(() => {}); return null; }
      chunks.push(value);
    }
    return { type: (r.headers.get("content-type") ?? "").toLowerCase(), bytes: Buffer.concat(chunks) };
  }
  return null;
}

/** Fichier d'un lien http(s) ou IPFS : chaque passerelle est essayée jusqu'à la bonne. */
export async function readMedia(raw: string, o: { accept?: string; max?: number; timeoutMs?: number } = {}): Promise<Media | null> {
  for (const u of mediaUrls(raw)) {
    const m = await one(u, o.accept ?? "*/*", o.max ?? 5 * 1024 * 1024, o.timeoutMs ?? 8000).catch(() => null);
    if (m) return m;
  }
  return null;
}
