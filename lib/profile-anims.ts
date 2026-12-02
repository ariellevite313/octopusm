/**
 * Animations d'avatar du profil : chacune se débloque quand le solde Omero atteint son seuil (pas l'XP ni le niveau).
 * La couronne royale se pose en plus sur n'importe quelle animation, à partir de 1 milliard d'Omero.
 * Le dessin de chaque animation est dans public/profile/anims.json (chargé à la demande).
 */
export type AnimId = "neon" | "aura" | "fire" | "galaxy" | "orbit" | "plasma" | "laurel" | "phoenix" | "ice" | "lightning" | "rainbow" | "diamond" | "sakura" | "cyber" | "solar" | "blackhole" | "crown" | "angel" | "legend";
export type Anim = { id: AnimId; label: string; need: number };

export const ANIMS: Anim[] = [
  { id: "neon", label: "Neon", need: 0 },
  { id: "aura", label: "Aura", need: 0 },
  { id: "fire", label: "Fire", need: 0 },
  { id: "galaxy", label: "Galaxy", need: 0 },
  { id: "orbit", label: "Orbit", need: 100000 },
  { id: "plasma", label: "Plasma", need: 250000 },
  { id: "laurel", label: "Laurel", need: 500000 },
  { id: "phoenix", label: "Phoenix", need: 1000000 },
  { id: "ice", label: "Ice", need: 2500000 },
  { id: "lightning", label: "Lightning", need: 5000000 },
  { id: "rainbow", label: "Rainbow", need: 10000000 },
  { id: "diamond", label: "Diamond", need: 20000000 },
  { id: "sakura", label: "Sakura", need: 30000000 },
  { id: "cyber", label: "Cyber", need: 40000000 },
  { id: "solar", label: "Solar", need: 50000000 },
  { id: "blackhole", label: "Black hole", need: 100000000 },
  { id: "crown", label: "Crown", need: 250000000 },
  { id: "angel", label: "Angel", need: 500000000 },
  { id: "legend", label: "Legend", need: 1000000000 },
];

export const ROYAL_CROWN_NEED = 1_000_000_000;

export const isAnimId = (s: unknown): s is AnimId => typeof s === "string" && ANIMS.some((a) => a.id === s);
export const animOf = (id: string | null | undefined) => ANIMS.find((a) => a.id === id) ?? null;
export const canUseAnim = (a: Anim, balance: number) => balance >= a.need;

/** Solde Omero d'un wallet : somme de ses mouvements d'Omero. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function omeroBalance(db: any, wallet: string): Promise<number> {
  const evm = /^0x[0-9a-fA-F]{40}$/.test(wallet);
  const { data } = await db.from("octo_transactions").select("amount")[evm ? "ilike" : "eq"]("wallet_address", wallet).limit(50_000);
  return ((data ?? []) as { amount: number }[]).reduce((s, t) => s + Number(t.amount || 0), 0);
}
