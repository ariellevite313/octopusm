/**
 * Vérifie qu'une image se décode en entier. Un agent IA qui envoie une image en base64 la coupe parfois :
 * le début (en-tête JPEG/PNG) est bon, mais le fichier est incomplet et s'affiche cassé.
 */
export const INCOMPLETE_IMAGE = "The image is incomplete or damaged. Send the whole file, or a public https link to the image.";

export async function imageComplete(buf: Uint8Array | ArrayBuffer): Promise<boolean> {
  const b = Buffer.from(buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf);
  if (b.length < 64) return false;
  let sharp: (typeof import("sharp"))["default"];
  try { sharp = (await import("sharp")).default; } catch { return true; } // sans sharp : pas de contrôle
  try {
    await sharp(b, { failOn: "truncated", animated: false, limitInputPixels: 100_000_000 }).resize(16, 16, { fit: "inside" }).raw().toBuffer();
    return true;
  } catch { return false; }
}
