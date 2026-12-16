/**
 * Recherche de pièges dans les PDF et documents avant l'envoi dans un message.
 * Refusés : code JavaScript ou lancement de programme dans un PDF, fichiers cachés à l'intérieur, PDF chiffrés (impossibles à vérifier),
 * macros et objets intégrés dans Word / Excel / PowerPoint, modèle distant (piège classique), objets OLE dans un RTF,
 * formules qui lancent des commandes dans un CSV.
 * Renvoie null si le fichier est sain, sinon la raison (en anglais, traduite à l'affichage).
 */
import { inflateRawSync, inflateSync } from "node:zlib";

const MAX_INFLATE = 60 * 1024 * 1024;
const latin = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("latin1");

/** Noms PDF écrits en #xx (« /J#61vaScript ») remis en clair */
const pdfNames = (s: string) => s.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

const PDF_TRAPS: [RegExp, string][] = [
  [/\/(JavaScript|JS)\b/, "The PDF contains JavaScript code."],
  [/\/Launch\b/, "The PDF tries to launch a program."],
  [/\/(EmbeddedFiles?|FileAttachment)\b/, "The PDF hides other files inside it."],
  [/\/(RichMedia|XFA)\b/, "The PDF contains active content (Flash or forms with scripts)."],
  [/\/(SubmitForm|ImportData|GoToE|GoToR)\b/, "The PDF tries to send data or open other documents."],
];

function scanPdf(b: Uint8Array): string | null {
  const raw = latin(b);
  if (/\/Encrypt\b/.test(pdfNames(raw))) return "The PDF is encrypted, so it cannot be checked.";
  const parts = [pdfNames(raw)];
  // Contenu compressé (FlateDecode) : on le décompresse pour y chercher aussi
  let total = 0;
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) && total < MAX_INFLATE) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    try {
      const out = inflateSync(b.subarray(start, end), { maxOutputLength: MAX_INFLATE - total });
      total += out.length;
      parts.push(pdfNames(out.toString("latin1")));
    } catch { /* flux non compressé ou image : déjà lu en clair */ }
    re.lastIndex = end;
  }
  const all = parts.join("\n");
  for (const [rx, why] of PDF_TRAPS) if (rx.test(all)) return why;
  return null;
}

type ZipEntry = { name: string; method: number; size: number; local: number };

function zipEntries(b: Uint8Array): ZipEntry[] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  for (let k = 0; k < count && p + 46 <= b.length; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true), e = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    out.push({ name: latin(b.subarray(p + 46, p + 46 + n)), method, size, local });
    p += 46 + n + e + c;
  }
  return out;
}

function zipRead(b: Uint8Array, z: ZipEntry): string {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(z.local, true) !== 0x04034b50) return "";
  const start = z.local + 30 + v.getUint16(z.local + 26, true) + v.getUint16(z.local + 28, true);
  const data = b.subarray(start, start + z.size);
  try { return z.method === 8 ? inflateRawSync(data, { maxOutputLength: 5 * 1024 * 1024 }).toString("utf8") : latin(data); } catch { return ""; }
}

function scanZipDoc(b: Uint8Array): string | null {
  const entries = zipEntries(b);
  if (!entries) return "The document is damaged and cannot be checked.";
  for (const z of entries) {
    const n = z.name.toLowerCase();
    if (/vbaproject\.bin|vbadata\.xml|macrosheets\/|(^|\/)basic\/|(^|\/)scripts\//.test(n)) return "The document contains macros (code that runs when you open it).";
    if (/activex|oleobject|embeddings\/.*\.(bin|exe|dll|js|vbs|bat|cmd|scr|ps1|jar|msi|lnk|hta)$/.test(n) || /\.(exe|dll|js|vbs|bat|cmd|scr|ps1|jar|msi|lnk|hta)$/.test(n)) return "The document hides a program or an active object inside it.";
  }
  // Modèle ou objet chargé depuis Internet à l'ouverture : piège très utilisé
  for (const z of entries.filter((e) => e.name.endsWith(".rels")).slice(0, 60)) {
    const xml = zipRead(b, z);
    if (/TargetMode="External"/i.test(xml) && /Type="[^"]*(attachedTemplate|oleObject|frame|subDocument|externalLink)"/i.test(xml)) return "The document loads content from the Internet when it opens.";
  }
  return null;
}

function scanOle(b: Uint8Array): string | null {
  const s = latin(b);
  const u16 = (w: string) => w.split("").join("\u0000");
  if (s.includes(u16("_VBA_PROJECT")) || s.includes(u16("Macros")) || s.includes(u16("VBA"))) return "The document contains macros (code that runs when you open it).";
  if (s.includes(u16("ObjectPool")) || s.includes("\u0001" + u16("Ole10Native"))) return "The document hides an active object inside it.";
  return null;
}

export function scanDocument(ext: string, b: Uint8Array): string | null {
  if (ext === "pdf") return scanPdf(b);
  if (["docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(ext)) return scanZipDoc(b);
  if (["doc", "xls", "ppt"].includes(ext)) return scanOle(b);
  if (ext === "rtf") return /\\obj(data|update|link|emb|autlink|ocx)\b|\\object\b/i.test(latin(b)) ? "The document hides an active object inside it." : null;
  if (ext === "csv") return /(^|[,;\t"])\s*[=+\-@].*\b(cmd|powershell|mshta|DDE|HYPERLINK|WEBSERVICE|IMPORTXML|IMPORTDATA|EXEC)\b/im.test(latin(b)) ? "The spreadsheet contains formulas that can run commands." : null;
  return null;
}
