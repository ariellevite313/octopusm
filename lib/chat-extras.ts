/**
 * Réponses à un message et notes vocales (messages privés, groupes, chaînes). Sans changer les tables : tout est gardé dans le texte du message.
 *  - réponse : « re:<id du message cité> » puis une ligne, puis le message (texte, GIF, fichier ou vocal)
 *  - vocal   : « aud:{"url","dur"} », l'adresse doit être dans le stockage chat-audio d'OM
 */
import { parseFile } from "@/lib/chat-files";

export const AUDIO_BUCKET = "chat-audio";
export const AUDIO_MAX = 5 * 1024 * 1024;
export const AUDIO_MAX_SECONDS = 300;
export type ChatAudio = { url: string; dur: number };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const REPLY_HEAD = new RegExp(`^re:(${UUID})\\n`, "i");

/** Sépare « re:<id>\n » du message lui-même */
export function splitReply(body: string): { replyId: string | null; inner: string } {
  const m = REPLY_HEAD.exec(body);
  return m ? { replyId: m[1].toLowerCase(), inner: body.slice(m[0].length) } : { replyId: null, inner: body };
}
/** Le texte libre d'une personne ne peut pas imiter une réponse */
export const looksLikeReply = (text: string) => REPLY_HEAD.test(text);
export const withReply = (replyId: string | null | undefined, inner: string) => (replyId ? `re:${replyId}\n${inner}` : inner);

export const encodeAudio = (a: ChatAudio) => `aud:${JSON.stringify({ url: a.url, dur: Math.round(a.dur) })}`;
export function parseAudio(body: string): ChatAudio | null {
  if (!body.startsWith("aud:{")) return null;
  try {
    const o = JSON.parse(body.slice(4)) as Partial<ChatAudio>;
    if (typeof o.url !== "string" || typeof o.dur !== "number" || !(o.dur >= 0) || o.dur > AUDIO_MAX_SECONDS + 5) return null;
    if (!/^https?:\/\/[^/]+\/storage\/v1\/object\/public\/chat-audio\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\.(webm|ogg|m4a)$/.test(o.url)) return null;
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
    if (base && !o.url.startsWith(`${base}/storage/v1/object/public/chat-audio/`)) return null;
    return { url: o.url, dur: Math.round(o.dur) };
  } catch { return null; }
}

/** Aperçu court d'un message : pour la citation, le message épinglé et le dernier message de la liste */
export function previewOf(body: string): string {
  const inner = splitReply(body).inner;
  if (inner.startsWith("gif:")) return "GIF";
  if (inner.startsWith("aud:")) return "Voice message";
  const f = parseFile(inner);
  if (f) return f.name;
  return inner.replace(/\s+/g, " ").slice(0, 120);
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
