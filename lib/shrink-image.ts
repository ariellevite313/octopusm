/**
 * Réduit une photo dans le navigateur avant l'envoi (2048 px de côté au plus, JPEG 85 %),
 * pour que 8 images passent vite. Les GIF et les petites images restent telles quelles.
 */
const MAX_SIDE = 2048;

export async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif" || file.size < 900_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const type = file.type === "image/png" && k === 1 ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, type, 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + (type === "image/png" ? ".png" : ".jpg"), { type });
  } catch {
    return file;
  }
}
