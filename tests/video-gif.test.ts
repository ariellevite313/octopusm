import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { encodeGif, quantize } from "@/lib/video-gif";

describe("video-gif encoder", () => {
  it("writes an animated GIF that decodes with the right size, frames and colors", async () => {
    const w = 120, h = 40;
    const frames: Uint8Array[] = [];
    for (let f = 0; f < 3; f++) {
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const x = i % w;
        rgba[i * 4] = x < 40 ? 255 : 0; rgba[i * 4 + 1] = x >= 40 && x < 80 ? 255 : 0; rgba[i * 4 + 2] = x >= 80 ? 255 : (f * 100) % 256; rgba[i * 4 + 3] = 255;
      }
      frames.push(quantize(rgba, w, h));
    }
    // Image plus grande et variée : force la remise à zéro de la table LZW
    const big = new Uint8ClampedArray(300 * 300 * 4);
    for (let i = 0; i < 300 * 300; i++) { big[i * 4] = (i * 7) % 256; big[i * 4 + 1] = (i * 13) % 256; big[i * 4 + 2] = (i * 29) % 256; big[i * 4 + 3] = 255; }
    const gif = Buffer.from(await encodeGif(frames, w, h, 10).arrayBuffer());
    const m = await sharp(gif, { animated: true }).metadata();
    expect(m.format).toBe("gif");
    expect(m.width).toBe(w);
    expect(m.pageHeight).toBe(h);
    expect(m.pages).toBe(3);
    const px = await sharp(gif).raw().toBuffer();
    // Premier pixel rouge, pixel du milieu vert
    expect(px[0]).toBeGreaterThan(200); expect(px[1]).toBeLessThan(60);
    const mid = (20 * w + 60) * 3;
    expect(px[mid + 1]).toBeGreaterThan(200);
    const g2 = Buffer.from(await encodeGif([quantize(big, 300, 300)], 300, 300, 10).arrayBuffer());
    const raw = await sharp(g2).raw().toBuffer();
    expect(raw.length).toBe(300 * 300 * 3);
    const i = 12345; // couleur proche de l'originale (palette + tramage)
    expect(Math.abs(raw[i * 3] - big[i * 4])).toBeLessThan(80);
  });
});
