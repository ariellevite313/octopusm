/**
 * Navigateur : rend une image acceptable pour un NFT (JPG, PNG, WEBP ou GIF, 8 Mo au plus).
 * Une photo HEIC d'iPhone ou une image trop lourde est convertie en JPEG (3000 px de côté au plus) au lieu d'être refusée.
 */
const OK = /^image\/(jpeg|png|webp|gif)$/;
const MAX = 8 * 1024 * 1024, SIDE = 3000;

export async function prepNftImage(file: File): Promise<File> {
  if (OK.test(file.type) && file.size <= MAX) return file;
  if (file.type === "image/gif") throw new Error("File too large. Max 8MB.");
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error("Use a JPG, PNG, WEBP or GIF image"); }
  for (const q of [0.9, 0.8, 0.7]) {
    const k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
    if (blob && blob.size <= MAX) { bmp.close?.(); return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }); }
  }
  bmp.close?.();
  throw new Error("File too large. Max 8MB.");
}
