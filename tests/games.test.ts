import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { byPlays, FEATURED, GAMES, isGame } from "@/lib/games";

describe("Page Gaming", () => {
  it("n'accepte que les jeux de la liste", () => {
    for (const g of GAMES) expect(isGame(g.id)).toBe(true);
    for (const x of ["", "x", null, 3, "race'; drop table", "__proto__"]) expect(isGame(x)).toBe(false);
  });
  it("classe par parties, puis garde l'ordre de la liste", () => {
    expect(byPlays({}).map((g) => g.id)).toEqual(GAMES.map((g) => g.id));
    expect(byPlays({ race: 5, monsters: 2 }).map((g) => g.id).slice(0, 2)).toEqual(["race", "monsters"]);
  });
  it("a une image et un lien sefaco.xyz pour chaque jeu", () => {
    for (const g of [...GAMES, FEATURED]) { expect(existsSync(`public${g.image}`)).toBe(true); expect(g.url.startsWith("https://sefaco.xyz/")).toBe(true); }
    expect(isGame(FEATURED.id)).toBe(true);
  });
});
