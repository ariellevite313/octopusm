import { describe, expect, it } from "vitest";
import { ipfsPath, mediaUrls } from "@/lib/ipfs";
import { imageOf, resolveImage } from "@/lib/token-logo-find";
import { evmFeeBps } from "@/lib/swap/evm";
const C = "QmfUM1nhLWEXG7LmDpRJPEwWvBb1KAoBeVi8kYnhnSowDp";
describe("logos", () => {
  it("reads every form of IPFS link", () => {
    for (const u of [`ipfs://${C}`, `ipfs://ipfs/${C}`, `https://ipfs.io/ipfs/${C}`, `https://x.mypinata.cloud/ipfs/${C}?a=1`, C]) expect(ipfsPath(u)).toBe(C);
    expect(ipfsPath(`ipfs://${C}/0`)).toBe(`${C}/0`);
    expect(ipfsPath(`https://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.dweb.link/a.png`)).toBe("bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/a.png");
    for (const u of ["https://omdot.fun/logo.png", `ipfs://${C}/../x`, "", null]) expect(ipfsPath(u)).toBeNull();
    expect(mediaUrls("javascript:alert(1)")).toEqual([]);
    expect(mediaUrls("file:///etc/passwd")).toEqual([]);
  });
  it("finds the image in metadata, embedded or not", async () => {
    expect(imageOf({ image: "ipfs://x" })).toBe("ipfs://x");
    expect(imageOf({ name: "x" })).toBeNull();
    const j = JSON.stringify({ image: "data:image/png;base64,iVBORw0KGgo=" });
    expect((await resolveImage(j))?.type).toBe("image/png");
    expect((await resolveImage(`data:application/json;base64,${Buffer.from(j).toString("base64")}`))?.bytes.length).toBe(8);
  });
  it("never reads a private address", async () => {
    for (const u of ["http://127.0.0.1:5432/", "http://localhost/a.png", "http://169.254.169.254/latest"]) expect(await resolveImage(u)).toBeNull();
  });
});
describe("Ink fees", () => {
  it("takes 0.3 % on tokens and 0.03 % on majors, like the other networks", () => {
    expect(evmFeeBps("ink", "0x48041f42f403dbb5def3da39f03f444fdf89c3b2")).toBe(30);
    expect(evmFeeBps("ink", "0x2d270e6886d130d724215a266106e6832161eaed")).toBe(3);
  });
});
