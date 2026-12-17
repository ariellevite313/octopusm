/**
 * POST /api/chat-audio (multipart « audio ») : dépose une note vocale (5 Mo au plus) pour l'envoyer dans un message.
 * Renvoie { url } ; le message est ensuite envoyé avec { audio: { url, dur } } (voir lib/chat-extras).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { AUDIO_BUCKET, AUDIO_MAX } from "@/lib/chat-extras";

export const dynamic = "force-dynamic";

/** Reconnaît le conteneur par ses premiers octets (webm, ogg, mp4/m4a) */
function sniff(b: Uint8Array): { ext: "webm" | "ogg" | "m4a"; type: string } | null {
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: "webm", type: "audio/webm" };
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return { ext: "ogg", type: "audio/ogg" };
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return { ext: "m4a", type: "audio/mp4" };
  return null;
}

export async function POST(req: Request) {
  { const lim = await limited(req, "chat-audio", 40, 600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No audio provided" }, { status: 400 });
  if (file.size === 0 || file.size > AUDIO_MAX) return NextResponse.json({ error: "Voice message too long" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return NextResponse.json({ error: "Unsupported audio format" }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const path = `${s.wallet}/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await db.storage.from(AUDIO_BUCKET).upload(path, bytes, { contentType: kind.type, upsert: false, cacheControl: "31536000" });
  if (error) { console.error("[chat-audio]", error.message); return NextResponse.json({ error: "Could not upload right now" }, { status: 500 }); }
  return NextResponse.json({ url: db.storage.from(AUDIO_BUCKET).getPublicUrl(path).data.publicUrl as string });
}
