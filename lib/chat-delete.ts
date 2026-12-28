/** Suppression d'un message pour tout le monde (messages privés, groupes, chaînes). Côté serveur uniquement. */
import { AUDIO_BUCKET, parseAudio, splitReply } from "@/lib/chat-extras";
import { FILE_BUCKET, parseFile } from "@/lib/chat-files";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** L'auteur retire son message ; le créateur et les admins d'un groupe ou d'une chaîne retirent celui de n'importe qui */
export function canDelete(me: string, sender: string, role: string | null): boolean {
  if (!role) return false;
  return me === sender || role === "owner" || role === "admin";
}

/** Texte montré dans la liste des discussions pour un message (même règle qu'à l'envoi) */
export function listText(body: string): string {
  const { inner } = splitReply(body);
  if (parseAudio(inner)) return "Voice message";
  const f = parseFile(inner);
  if (f) return `File: ${f.name}`.slice(0, 140);
  return inner.startsWith("gif:") ? "GIF" : inner.slice(0, 140);
}

/** Fichier ou vocal d'un message : son emplacement, seulement s'il est dans le dossier de l'auteur (jamais le fichier d'un autre) */
export function storedFile(body: string, sender: string): { bucket: string; path: string } | null {
  const { inner } = splitReply(body);
  const audio = parseAudio(inner), url = audio?.url ?? parseFile(inner)?.url;
  if (!url) return null;
  const bucket = audio ? AUDIO_BUCKET : FILE_BUCKET;
  const path = url.split(`/storage/v1/object/public/${bucket}/`)[1];
  return path?.startsWith(`${sender}/`) ? { bucket, path } : null;
}

/** Efface le message, son fichier, et remet le bon « dernier message » dans la liste. false = la base a refusé. */
export async function deleteForEveryone(db: Db, where: "chat" | "dm", parentId: string, msg: { id: string; sender: string; body: string }): Promise<boolean> {
  const table = where === "chat" ? "chat_messages" : "dm_messages";
  const key = where === "chat" ? "chat_id" : "conversation_id";
  const { error } = await db.from(table).delete().eq("id", msg.id).eq(key, parentId);
  if (error) { console.error("[chat-delete]", error.message); return false; }
  const file = storedFile(msg.body, msg.sender);
  if (file) await db.storage.from(file.bucket).remove([file.path]).then((r: { error?: { message: string } | null }) => { if (r?.error) console.error("[chat-delete]", r.error.message); }, () => {});
  const { data: last } = await db.from(table).select("sender, body, created_at").eq(key, parentId).not("body", "like", "sys:%").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const patch = last ? { last_text: listText(last.body), last_sender: last.sender, last_message_at: last.created_at } : { last_text: null, last_sender: null };
  await db.from(where === "chat" ? "chats" : "dm_conversations").update(patch).eq("id", parentId);
  if (where === "chat") await db.from("chats").update({ pinned_id: null }).eq("id", parentId).eq("pinned_id", msg.id);
  return true;
}
