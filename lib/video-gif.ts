/**
 * Vidéo courte (6 s au plus) transformée en GIF animé dans le navigateur, sans bibliothèque :
 * images lues à intervalle régulier, palette fixe de 252 couleurs avec tramage, compression LZW du format GIF.
 * Sert pour la bannière et la photo de profil.
 */

export const VIDEO_GIF_MAX_S = 6;
export type Rect = { x: number; y: number; w: number; h: number };

// ── Palette fixe 6 × 7 × 6 et tramage ordonné (Bayer 4 × 4) ────────────────
const RL = 6, GL = 7, BL = 6;
const PALETTE = (() => {
  const p = new Uint8Array(256 * 3);
  let i = 0;
  for (let r = 0; r < RL; r++) for (let g = 0; g < GL; g++) for (let b = 0; b < BL; b++) {
    p[i * 3] = Math.round((r * 255) / (RL - 1)); p[i * 3 + 1] = Math.round((g * 255) / (GL - 1)); p[i * 3 + 2] = Math.round((b * 255) / (BL - 1));
    i++;
  }
  return p;
})();
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

export function quantize(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, d = BAYER[(y & 3) * 4 + (x & 3)];
    const q = (v: number, levels: number) => Math.min(levels - 1, Math.max(0, Math.round((v / 255) * (levels - 1) + d)));
    out[i] = q(rgba[i * 4], RL) * GL * BL + q(rgba[i * 4 + 1], GL) * BL + q(rgba[i * 4 + 2], BL);
  }
  return out;
}

// ── Écriture du fichier GIF ────────────────────────────────────────────────
class Bytes {
  buf = new Uint8Array(1 << 20); n = 0;
  byte(v: number) { if (this.n >= this.buf.length) { const b = new Uint8Array(this.buf.length * 2); b.set(this.buf); this.buf = b; } this.buf[this.n++] = v & 255; }
  word(v: number) { this.byte(v); this.byte(v >> 8); }
  bytes(a: ArrayLike<number>) { for (let i = 0; i < a.length; i++) this.byte(a[i]); }
  str(s: string) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  out() { return this.buf.slice(0, this.n); }
}

/** Compression LZW du GIF (codes de longueur variable, table remise à zéro à 4096 entrées) */
function lzw(px: Uint8Array, o: Bytes) {
  const MIN = 8, CLEAR = 256, EOI = 257;
  o.byte(MIN);
  const block: number[] = [];
  let cur = 0, bits = 0;
  const emit = (code: number, size: number) => {
    cur |= code << bits; bits += size;
    while (bits >= 8) { block.push(cur & 255); cur >>>= 8; bits -= 8; if (block.length === 255) { o.byte(255); o.bytes(block); block.length = 0; } }
  };
  let dict = new Map<number, number>();
  let next = EOI + 1, size = MIN + 1;
  emit(CLEAR, size);
  let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix, size);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << size) && size < 12) size++;
    } else {
      emit(CLEAR, size);
      dict = new Map(); next = EOI + 1; size = MIN + 1;
    }
    prefix = k;
  }
  emit(prefix, size);
  emit(EOI, size);
  if (bits > 0) block.push(cur & 255);
  if (block.length) { o.byte(block.length); o.bytes(block); }
  o.byte(0);
}

/** Index de palette libre (252 couleurs utilisées) qui sert de couleur transparente pour les stickers */
export const GIF_CLEAR = 255;
export function encodeGif(frames: Uint8Array[], w: number, h: number, delayCs: number, transparent = false): Blob {
  const o = new Bytes();
  o.str("GIF89a"); o.word(w); o.word(h);
  o.byte(0xf7); o.byte(0); o.byte(0); // palette globale de 256 couleurs
  o.bytes(PALETTE);
  o.byte(0x21); o.byte(0xff); o.byte(11); o.str("NETSCAPE2.0"); o.byte(3); o.byte(1); o.word(0); o.byte(0); // en boucle
  for (const f of frames) {
    // Transparence : effacer l'image précédente (disposition 2) et marquer GIF_CLEAR comme transparent
    o.byte(0x21); o.byte(0xf9); o.byte(4); o.byte(transparent ? 0x09 : 0); o.word(delayCs); o.byte(transparent ? GIF_CLEAR : 0); o.byte(0);
    o.byte(0x2c); o.word(0); o.word(0); o.word(w); o.word(h); o.byte(0);
    lzw(f, o);
  }
  o.byte(0x3b);
  return new Blob([o.out()], { type: "image/gif" });
}

// ── Lecture de la vidéo ────────────────────────────────────────────────────
export function loadVideo(file: File): Promise<{ v: HTMLVideoElement; url: string }> {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
    let done = false;
    const ready = () => { if (done || !v.videoWidth) return; done = true; v.pause(); ok({ v, url }); };
    v.onloadeddata = ready;
    v.oncanplay = ready;
    v.onerror = () => { if (done) return; done = true; URL.revokeObjectURL(url); ko(new Error("This video cannot be read")); };
    v.load();
    // iPhone : la vidéo ne se charge pas tant qu'on ne la lance pas (muette, puis mise en pause dès qu'elle est prête)
    void v.play().then(ready, () => {});
    setTimeout(() => { if (!done) { done = true; URL.revokeObjectURL(url); ko(new Error("This video cannot be read")); } }, 15_000);
  });
}
export const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((ok) => {
  const done = () => { v.removeEventListener("seeked", done); ok(); };
  v.addEventListener("seeked", done);
  v.currentTime = t;
  setTimeout(done, 1500); // certains navigateurs n'annoncent pas toujours la fin
});

/** Première image de la vidéo en JPEG (pour le recadrage) et taille de la vidéo */
export async function videoPoster(file: File): Promise<{ poster: File; width: number; height: number; duration: number }> {
  const { v, url } = await loadVideo(file);
  try {
    await seek(v, Math.min(0.1, (v.duration || 1) / 2));
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const blob = await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error("This video cannot be read"))), "image/jpeg", 0.9));
    return { poster: new File([blob], "poster.jpg", { type: "image/jpeg" }), width: v.videoWidth, height: v.videoHeight, duration: v.duration };
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Vidéo -> GIF. `rect` : zone à garder (en pixels de la vidéo), sinon un carré au centre si `square`, sinon toute l'image.
 * Les 6 premières secondes au plus. Réessaie plus petit si le fichier dépasse `maxBytes`.
 */
export async function videoToGif(file: File, opts: { width: number; height: number; rect?: Rect; square?: boolean; maxBytes: number; onProgress?: (p: number) => void }): Promise<Blob> {
  const { v, url } = await loadVideo(file);
  try {
    const vw = v.videoWidth, vh = v.videoHeight;
    if (!vw || !vh) throw new Error("This video cannot be read");
    let r = opts.rect;
    if (!r) {
      if (opts.square) { const s = Math.min(vw, vh); r = { x: (vw - s) / 2, y: (vh - s) / 2, w: s, h: s }; }
      else r = { x: 0, y: 0, w: vw, h: vh };
    }
    const dur = Math.min(VIDEO_GIF_MAX_S, v.duration || VIDEO_GIF_MAX_S);
    const tries: [number, number][] = [[1, 10], [0.8, 8], [0.66, 6], [0.5, 5]];
    for (const [k, fps] of tries) {
      const w = Math.max(16, Math.round(opts.width * k)), h = Math.max(16, Math.round(opts.height * k));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = "high";
      const n = Math.max(1, Math.floor(dur * fps));
      const frames: Uint8Array[] = [];
      for (let i = 0; i < n; i++) {
        await seek(v, Math.min(dur - 0.01, i / fps));
        ctx.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, w, h);
        frames.push(quantize(ctx.getImageData(0, 0, w, h).data, w, h));
        opts.onProgress?.((i + 1) / n);
      }
      const gif = encodeGif(frames, w, h, Math.round(100 / fps));
      if (gif.size <= opts.maxBytes) return gif;
    }
    throw new Error("The video is too heavy. Try a shorter one.");
  } finally { URL.revokeObjectURL(url); }
}

/** Photo de profil : une vidéo devient un GIF carré (centre de l'image) ; les images passent telles quelles. */
export async function avatarFromFile(f: File): Promise<File> {
  if (!f.type.startsWith("video/")) return f;
  const gif = await videoToGif(f, { width: 240, height: 240, square: true, maxBytes: 1.9 * 1024 * 1024 });
  return new File([gif], "avatar.gif", { type: "image/gif" });
}
