import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkGame, checkReview, isGameId, isNew } from "@/lib/games";

const ok = { name: " Moto  race ", description: "Fast", category: "Racing", image: "https://x.com/a.png", url: "https://sefaco.xyz/moto", place: "main", status: "live" };

describe("Page Gaming", () => {
  it("accepte une fiche correcte et nettoie le nom", () => {
    expect(checkGame(ok)).toMatchObject({ game: { name: "Moto race", url: "https://sefaco.xyz/moto" } });
    expect(checkGame({ ...ok, status: "soon", url: "", image: null })).toHaveProperty("game");
    expect(checkGame({ ...ok, image: "/games/voltrack.webp" })).toHaveProperty("game");
  });
  it("refuse une fiche incomplète ou un lien dangereux", () => {
    for (const x of [{ name: " " }, { url: "" }, { image: null }, { url: "javascript:alert(1)" }, { url: "http://sefaco.xyz" }, { url: "https://evil.com/sefaco.xyz" }, { url: "https://sefaco.xyz.evil.com" }, { url: "https://sefaco.xyz@evil.com/" }, { url: "https://sefaco.xyz:8443/x" }, { url: "https://omdot.fun" }, { image: "/../x.webp" }, { place: "x" }, { status: "x" }]) expect(checkGame({ ...ok, ...x })).toHaveProperty("error");
  });
  it("marque un jeu neuf pendant 14 jours", () => {
    const now = Date.parse("2027-01-20");
    expect(isNew({ created_at: "2027-01-10" }, now)).toBe(true);
    expect(isNew({ created_at: "2027-01-01" }, now)).toBe(false);
  });
  it("vérifie l'identifiant, et toutes les images de départ existent", () => {
    expect(isGameId("sefaco-3d")).toBe(true);
    for (const x of ["", "A b", null, 3, "x'; drop"]) expect(isGameId(x)).toBe(false);
    const imgs = readFileSync("supabase/migrations/20270158_games_sefaco_update.sql", "utf8").match(/\/games\/[\w/-]+\.webp/g)!;
    expect(imgs.length).toBe(2);
    for (const i of imgs) expect(existsSync(`public${i}`)).toBe(true);
  });
  it("accepte un avis simple et refuse liens, adresses et avis vides", () => {
    const r = { game: "race", rating: 4, body: "Super jeu. Il manque un volant. C'est tout." };
    expect(checkReview(r)).toHaveProperty("review");
    for (const x of [{ game: "A b" }, { rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: "5" }, { body: " " }, { body: "a".repeat(601) }, { body: "va sur https://x.y" }, { body: "gagne sur evil.com vite" }, { body: "evil . xyz" }, { body: "envoie à 6fv4FDrPw8GRz8sb7Y7D2HeSdfGbRPqrPSSP5W2HUgom" }]) expect(checkReview({ ...r, ...x })).toHaveProperty("error");
  });
});
