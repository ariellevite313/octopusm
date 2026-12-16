import { describe, it, expect } from "vitest";
import { checkLink } from "@/lib/link-safety";

describe("vérificateur de liens d'Omero", () => {
  it("laisse passer les vrais sites", () => {
    for (const u of ["https://omdot.fun/post/1", "https://phantom.app", "x.com/OMdotFun/status/1", "https://jup.ag/swap", "https://dexscreener.com/solana/abc"]) expect(checkLink(u).level).toBe("safe");
  });
  it("bloque les imitations", () => {
    for (const u of ["https://phant0m.app/connect", "https://omdot-fun.xyz", "https://solflare-wallet.io", "https://jupiter-airdrop.net", "https://rnetamask.io", "https://phantorn.app"]) {
      const v = checkLink(u);
      expect(v.level, u).toBe("block");
      expect(v.reasons[0].t).toMatch(/imitates/);
    }
  });
  it("bloque les pièges techniques", () => {
    expect(checkLink("javascript:alert(1)").level).toBe("block");
    expect(checkLink("http://192.168.1.10/login").level).toBe("block");
    expect(checkLink("https://xn--phntom-3ua.app").level).toBe("block");
    expect(checkLink("https://google.com@evil.com").level).toBe("block");
    expect(checkLink("https://site.com/restore-wallet?seed-phrase=1").reasons.map((r) => r.t).join(" ")).toMatch(/recovery phrase/);
    expect(checkLink("https://update.zip").level).toBe("block");
  });
  it("avertit sans bloquer", () => {
    expect(checkLink("https://bit.ly/abc").level).toBe("warn");
    expect(checkLink("https://free-airdrop-claim.top").level).toBe("warn");
    expect(checkLink("https://monblog.com/article").level).toBe("unknown");
  });
});
describe("pas de fausse alerte", () => {
  it("sites normaux", () => {
    for (const u of ["https://tensorflow.org", "https://www.binance.us", "https://openai.com", "https://lemonde.fr/economie", "https://backpacker.com"]) expect(checkLink(u).level, u).not.toBe("block");
  });
});
