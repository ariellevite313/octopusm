import { afterEach, describe, expect, it, vi } from "vitest";
import { planSync, readFeed, syncGames, type FeedGame } from "@/lib/games-sync";

vi.mock("@/lib/rate-limit", () => ({ rateHit: async () => true }));
const raw = (id: string, x: object = {}) => ({ id, name: "Moto", description: "Fast", category: "Racing", image: "https://sefaco.xyz/a.webp", url: `https://sefaco.xyz/${id}`, ...x });
const row = (g: FeedGame, x: object = {}) => ({ ...g, pos: 1, source: "sefaco", ...x });
const feed = (...l: object[]) => readFeed({ games: l })!;

describe("liste des jeux de Sefaco", () => {
  it("garde les bons jeux et laisse les mauvais", () => {
    expect(feed(raw("a"), raw("a"), raw("B !"), raw("c", { url: "https://evil.com" }), raw("d", { image: "https://evil.com/x.png" }), raw("e", { name: "" }), raw("f", { status: "soon", url: undefined, image: undefined })).map((g) => g.id)).toEqual(["a", "f"]);
  });
  it("une liste illisible ou vide ne change rien", () => {
    for (const x of [null, "x", {}, { games: [] }, { games: "x" }, { games: Array(51).fill(raw("a")) }]) expect(readFeed(x)).toBeNull();
  });
  it("le lien direct entre jeux et place en haut reste à l'admin", () => expect(feed(raw("a", { place: "top" }))[0].place).toBe("main"));
});

describe("planSync", () => {
  const [a, b] = feed(raw("a"), raw("b"));
  it("ajoute un nouveau jeu en premier", () => expect(planSync([a, b], [row(a)]).add).toMatchObject([{ id: "b", pos: -1 }]));
  it("ne double pas un jeu déjà ajouté à la main", () => expect(planSync([a], [row(a, { id: "old", source: "admin" })]).add).toEqual([]));
  it("met à jour un jeu de Sefaco, jamais celui de l'admin", () => {
    const n = { ...a, name: "Moto 2" };
    expect(planSync([n], [row(a)]).update.map((g) => g.name)).toEqual(["Moto 2"]);
    expect(planSync([n], [row(a, { source: "admin", status: "hidden" })])).toEqual({ add: [], update: [], hide: [] });
  });
  it("cache un jeu retiré, et le remet s'il revient", () => {
    expect(planSync([a], [row(a), row(b), row(b, { id: "mine", source: "admin" })]).hide).toEqual(["b"]);
    expect(planSync([a, b], [row(a), row(b, { status: "hidden" })]).update.map((g) => g.status)).toEqual(["live"]);
  });
  it("rien à faire quand tout est pareil", () => expect(planSync([a, b], [row(a), row(b)])).toEqual({ add: [], update: [], hide: [] }));
});

describe("syncGames", () => {
  afterEach(() => vi.unstubAllGlobals());
  const db = { from: () => { throw new Error("la base ne doit pas être touchée"); } };
  it("ne touche à rien si Sefaco répond une page web, une erreur ou rien", async () => {
    for (const f of [async () => new Response("<!DOCTYPE html>", { headers: { "content-type": "text/html" } }), async () => new Response("{}", { status: 500 }), async () => { throw new Error("panne"); }, async () => new Response("{", { headers: { "content-type": "application/json" } })]) {
      vi.stubGlobal("fetch", f); await expect(syncGames(db)).resolves.toBeUndefined();
    }
  });
});
