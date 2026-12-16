/**
 * POST /api/chat-files (multipart « file ») : dépose un PDF ou un document (10 Mo au plus) pour l'envoyer dans un message.
 * Renvoie { url, name, size } ; le message est envoyé ensuite avec { file } (voir lib/chat-files).
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireWallet } from "@/lib/social/session";
import { limited } from "@/lib/limit";
import { extOf, FILE_BUCKET, FILE_MAX, FILE_TYPES, safeName, sniffDoc } from "@/lib/chat-files";
import { scanDocument } from "@/lib/doc-scan";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  { const lim = await limited(req, "chat-file", 20, 600_000); if (lim) return lim; }
  const s = await requireWallet();
  if ("error" in s) return s.error;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return NextResponse.json({ error: "No file provided" }, { status: 400 });
  if (file.size > FILE_MAX) return NextResponse.json({ error: "File too large (max 10 MB)" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "This file is empty" }, { status: 400 });
  const name = safeName(file.name || "file");
  const ext = extOf(name);
  const type = FILE_TYPES[ext];
  if (!type) return NextResponse.json({ error: "Only PDF and documents (Word, Excel, PowerPoint, text)" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sniffDoc(ext, bytes)) return NextResponse.json({ error: "This file does not match its type" }, { status: 400 });
  // Pièges : code, macros, fichiers cachés, contenu chargé depuis Internet…
  const trap = scanDocument(ext, bytes);
  if (trap) return NextResponse.json({ error: trap }, { status: 400 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  const path = `${s.wallet}/${crypto.randomUUID()}/${name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80)}`;
  const { error } = await db.storage.from(FILE_BUCKET).upload(path, bytes, { contentType: type, upsert: false, cacheControl: "31536000" });
  if (error) { console.error("[chat-file]", error.message); return NextResponse.json({ error: "Could not upload right now" }, { status: 500 }); }
  const url = db.storage.from(FILE_BUCKET).getPublicUrl(path).data.publicUrl as string;
  return NextResponse.json({ url, name, size: bytes.length });
}
