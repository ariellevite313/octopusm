/** Page Gaming : jeux du partenaire Sefaco. Ils s'ouvrent sur sefaco.xyz ; OM compte seulement les parties lancées depuis ici. */
import { T } from "@/lib/i18n-mark";

export const GAMES = [
  { id: "adventure", name: T("Go on an adventure"), text: T("Harvest, sort, protect the forest and make briquettes."), category: T("Adventure"), image: "/games/adventure.webp", url: "https://sefaco.xyz/aventure" },
  { id: "monsters", name: T("Fight the monsters"), text: T("Fight and capture the waste monsters."), category: T("Combat"), image: "/games/monsters.webp", url: "https://sefaco.xyz/combat" },
  { id: "race", name: T("Car race"), text: T("Beat 3 opponents over 5 stages."), category: T("Racing"), image: "/games/race.webp", url: "https://sefaco.xyz/course" },
  { id: "sefaco-3d", name: "Sefaco 3D", text: T("An open city, monsters, races and evenings with friends, in 3D."), category: "3D", image: "/games/sefaco-3d.webp", url: "https://sefaco.xyz/3d" },
] as const;

export type Game = (typeof GAMES)[number];
/** Grande image du haut : Aura City se joue dans Sefaco 3D */
export const FEATURED = { id: "sefaco-3d", name: "Aura City", image: "/games/aura-city.webp", url: "https://sefaco.xyz/3d" } as const;

export const isGame = (id: unknown): id is Game["id"] => typeof id === "string" && GAMES.some((g) => g.id === id);

/** Les plus joués d'abord ; à égalité, l'ordre de la liste */
export const byPlays = (plays: Record<string, number>): Game[] => [...GAMES].sort((a, b) => (plays[b.id] ?? 0) - (plays[a.id] ?? 0));
