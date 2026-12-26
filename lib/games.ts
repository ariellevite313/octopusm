/** Page Gaming : règles des jeux, gérés dans Admin > Games (table games). Pur, testé, utilisable côté navigateur. */
import { cleanHttpsUrl } from "@/lib/https-url";

export const PLACES = ["top", "main"] as const;
export const STATUSES = ["live", "soon", "hidden"] as const;
export type Game = { id: string; name: string; description: string; category: string; image: string | null; url: string | null; place: (typeof PLACES)[number]; status: (typeof STATUSES)[number]; pos: number; plays: number; created_at: string };
export type GameInput = Pick<Game, "name" | "description" | "category" | "image" | "url" | "place" | "status">;

/** Jeu en ligne de Sefaco 3D : réservé aux wallets qui détiennent au moins ce montant (règle affichée par le jeu) */
export const ONLINE_AURA = 100_000;
const NEW_DAYS = 14;

export const isNew = (g: Pick<Game, "created_at">, now = Date.now()) => now - Date.parse(g.created_at) < NEW_DAYS * 86_400_000;
export const isGameId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v);

/** Sécurité : Gaming n'ouvre que les jeux de Sefaco, sur https://sefaco.xyz exactement (vérifié ici, dans la base et à l'affichage) */
export function gameUrl(v: unknown): string | null {
  const u = cleanHttpsUrl(v);
  return u && new URL(u).host === "sefaco.xyz" ? u : null;
}

/** Vérifie une fiche envoyée par l'admin. Un jeu jouable a toujours un lien https et une image. */
export function checkGame(b: Record<string, unknown>): { game: GameInput } | { error: string } {
  const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const name = txt(b.name, 60);
  if (!name) return { error: "Name missing" };
  const place = PLACES.find((p) => p === b.place), status = STATUSES.find((s) => s === b.status);
  if (!place || !status) return { error: "Invalid place or status" };
  const image = typeof b.image === "string" && /^\/games\/[a-z0-9/-]+\.webp$/.test(b.image) ? b.image : cleanHttpsUrl(b.image);
  const url = gameUrl(b.url);
  if (b.url && !url) return { error: "Only links to https://sefaco.xyz are allowed" };
  if (status === "live" && !url) return { error: "A live game needs a link" };
  if (status === "live" && !image) return { error: "A live game needs an image" };
  return { game: { name, description: txt(b.description, 160), category: txt(b.category, 30), image, url, place, status } };
}

export const REVIEW_MAX = 600;
// Pas de lien ni d'adresse dans un avis : c'est par là que passent les arnaques
const LINK = /https?:|www\.|\b[a-z0-9-]+\s?\.\s?(com|net|org|io|xyz|fun|app|me|gg|co|ru|top|link|site|online|info|finance|dev|shop|club|live|pro|vip)\b/i;
const ADDRESS = /0x[0-9a-f]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}/i;

/** Vérifie un avis de joueur : jeu, 1 à 5 étoiles, un vrai texte sans lien ni adresse. */
export function checkReview(b: Record<string, unknown>): { review: { game: string; rating: number; body: string } } | { error: string } {
  if (!isGameId(b.game)) return { error: "Unknown game" };
  if (typeof b.rating !== "number" || !Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) return { error: "Choose 1 to 5 stars" };
  const body = typeof b.body === "string" ? b.body.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim() : "";
  if (body.length < 3) return { error: "Write a few words" };
  if (body.length > REVIEW_MAX) return { error: "600 characters at most" };
  if (LINK.test(body) || ADDRESS.test(body)) return { error: "Links and wallet addresses are not allowed in a review" };
  return { review: { game: b.game, rating: b.rating, body } };
}
