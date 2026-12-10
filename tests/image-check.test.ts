import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { imageComplete } from "@/lib/image-check";

describe("imageComplete", () => {
  it("accepts a whole JPEG and refuses a cut one", async () => {
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#3366ff" } }).jpeg().toBuffer();
    expect(await imageComplete(jpg)).toBe(true);
    expect(await imageComplete(jpg.subarray(0, 150))).toBe(false);
    expect(await imageComplete(jpg.subarray(0, Math.floor(jpg.length / 2)))).toBe(false);
  });
  it("accepts a whole PNG and refuses a cut one", async () => {
    const png = await sharp({ create: { width: 64, height: 64, channels: 4, background: "#ff0000" } }).png().toBuffer();
    expect(await imageComplete(png)).toBe(true);
    expect(await imageComplete(png.subarray(0, png.length - 20))).toBe(false);
  });
});
