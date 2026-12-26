import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { byPlays, checkGame, isGameId, isNew, type Game } from "@/lib/games";

const ok = { name: " Moto  race ", description: "Fast", category: "Racing", image: "https://x.com/a.png", url: "https://sefaco.xyz/moto", place: "main", status: "live" };

describe("Page Gaming", () => {
  it("accepte une fiche correcte et nettoie le nom", () => {
    expect(checkGame(ok)).toMatchObject({ game: { name: "Moto race", url: "https://sefaco.xyz/moto" } });
    expect(checkGame({ ...ok, status: "soon", url: "", image: null })).toHaveProperty("game");
    expect(checkGame({ ...ok, image: "/games/race.webp" })).toHaveProperty("game");
  });
  it("refuse une fiche incomplète ou un lien dangereux", () => {
    for (const x of [{ name: " " }, { url: "" }, { image: null }, { url: "javascript:alert(1)" }, { url: "http://sefaco.xyz" }, { url: "https://evil.com/sefaco.xyz" }, { url: "https://sefaco.xyz.evil.com" }, { url: "https://sefaco.xyz@evil.com/" }, { url: "https://sefaco.xyz:8443/x" }, { url: "https://omdot.fun" }, { image: "/../x.webp" }, { place: "x" }, { status: "x" }]) expect(checkGame({ ...ok, ...x })).toHaveProperty("error");
  });
  it("classe par parties, puis garde l'ordre de l'admin", () => {
    const g = (id: string, pos: number, plays: number) => ({ id, pos, plays }) as Game;
    expect(byPlays([g("a", 1, 0), g("b", 2, 5), g("c", 0, 0)]).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("marque un jeu neuf pendant 14 jours", () => {
    const now = Date.parse("2027-01-20");
    expect(isNew({ created_at: "2027-01-10" }, now)).toBe(true);
    expect(isNew({ created_at: "2027-01-01" }, now)).toBe(false);
  });
  it("vérifie l'identifiant, et toutes les images de départ existent", () => {
    expect(isGameId("sefaco-3d")).toBe(true);
    for (const x of ["", "A b", null, 3, "x'; drop"]) expect(isGameId(x)).toBe(false);
    const imgs = readFileSync("supabase/migrations/20270157_games.sql", "utf8").match(/\/games\/[\w/-]+\.webp/g)!;
    expect(imgs.length).toBe(5);
    for (const i of imgs) expect(existsSync(`public${i}`)).toBe(true);
  });
});
