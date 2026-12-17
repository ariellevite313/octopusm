/**
 * Fichiers (PDF et documents) envoyés dans les messages privés, groupes et chaînes. 10 Mo au plus.
 * Un message fichier est gardé comme « file:{"url","name","size"} » ; l'adresse doit être dans le stockage chat-files d'OM.
 */
export const FILE_MAX = 10 * 1024 * 1024;
export const FILE_BUCKET = "chat-files";

/** Extensions acceptées et leur type. Pas d'exécutable ni d'archive (risque de virus). */
export const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  rtf: "application/rtf",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
};
export const FILE_ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(",");

export type ChatFile = { url: string; name: string; size: number };

export const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

/** Nom propre pour le stockage et l'affichage : sans chemin, sans caractères bizarres, 80 caractères au plus */
export function safeName(name: string) {
  const ext = extOf(name);
  const base = name.replace(/\.[^.]*$/, "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 70) || "file";
  return `${base}.${ext}`;
}

/** Vérifie les premiers octets : le fichier est bien du type annoncé par son extension */
export function sniffDoc(ext: string, b: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (ext === "pdf") return starts(0x25, 0x50, 0x44, 0x46, 0x2d); // %PDF-
  if (["docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(ext)) return starts(0x50, 0x4b, 0x03, 0x04); // zip des formats Office
  if (["doc", "xls", "ppt"].includes(ext)) return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1); // ancien Office
  if (ext === "rtf") return starts(0x7b, 0x5c, 0x72, 0x74, 0x66); // {\rtf
  if (["txt", "csv", "md"].includes(ext)) {
    // Texte : pas d'octet nul et de l'UTF-8 valide au début
    const head = b.subarray(0, 8192);
    if (head.includes(0)) return false;
    try { new TextDecoder("utf-8", { fatal: true }).decode(head.subarray(0, Math.max(0, head.length - 4))); return true; } catch { return false; }
  }
  return false;
}

export function encodeFile(f: ChatFile) {
  return `file:${JSON.stringify({ url: f.url, name: f.name, size: f.size })}`;
}

/** Lit un message fichier ; null si ce n'en est pas un ou si l'adresse n'est pas dans notre stockage */
export function parseFile(body: string): ChatFile | null {
  if (!body.startsWith("file:{")) return null;
  try {
    const o = JSON.parse(body.slice(5)) as Partial<ChatFile>;
    if (typeof o.url !== "string" || typeof o.name !== "string" || typeof o.size !== "number") return null;
    if (!/^https?:\/\/[^/]+\/storage\/v1\/object\/public\/chat-files\/[A-Za-z0-9_-]+\/[0-9a-f-]{36}\/[^?#]+$/.test(o.url)) return null;
    // Seulement notre propre stockage (sinon un faux « document » pointe vers un site piégé)
    const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
    if (base && !o.url.startsWith(`${base}/storage/v1/object/public/chat-files/`)) return null;
    if (/\/\.\.|%2e/i.test(o.url) || /[\s"'<>\\]/.test(o.url)) return null;
    if (!FILE_TYPES[extOf(o.name)] || o.size <= 0 || o.size > FILE_MAX) return null;
    return { url: o.url, name: o.name.slice(0, 90), size: o.size };
  } catch { return null; }
}

export function fileSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
