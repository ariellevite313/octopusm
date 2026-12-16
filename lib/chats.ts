/** Groupes et chaînes de diffusion (voir supabase/migrations/20270124_chat_groups_channels.sql). */
import { getProfiles } from "@/lib/profiles";
import { VERIFIED_MIN } from "@/lib/social/rank";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type ChatKind = "group" | "channel";
export const GROUP_MAX = 200;
export const CHAT_NAME_MAX = 48;
export const CHAT_DESC_MAX = 240;
export const CHAT_MSG_MAX = 2000;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Compte vérifié : 1000 Omero ou plus (même règle que le badge) */
export async function isVerified(db: Db, wallet: string): Promise<boolean> {
  const p = (await getProfiles(db, [wallet])).get(wallet);
  return (p?.octo ?? 0) >= VERIFIED_MIN;
}

/** Ma place dans le chat (null si je n'en suis pas membre) */
export async function myRole(db: Db, chatId: string, wallet: string): Promise<"owner" | "admin" | "member" | null> {
  const { data } = await db.from("chat_members").select("role").eq("chat_id", chatId).eq("wallet", wallet).maybeSingle();
  return (data?.role as "owner" | "admin" | "member" | undefined) ?? null;
}

/** Peut écrire : tout membre d'un groupe ; seulement le créateur ou un admin dans une chaîne */
export function canPost(kind: ChatKind, role: string | null): boolean {
  if (!role) return false;
  return kind === "group" || role === "owner" || role === "admin";
}
