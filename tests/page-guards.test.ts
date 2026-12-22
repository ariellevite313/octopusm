/** Garde-fous : le micro des notes vocales reste permis, et le fil ne recharge pas les librairies blockchain au démarrage. */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const find = (from: string, spec: string) => {
  const base = spec.startsWith("@/") ? path.join(ROOT, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  return base && [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((f) => /\.tsx?$/.test(f) && existsSync(f));
};
/** Chemin d'imports statiques (hors types et imports différés) d'un fichier jusqu'à une librairie */
function pathTo(entry: string, lib: RegExp): string[] | null {
  const queue: string[][] = [[path.join(ROOT, entry)]], seen = new Set(queue[0]);
  while (queue.length) {
    const p = queue.shift()!;
    for (const m of readFileSync(p[p.length - 1], "utf8").matchAll(/^(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      if (lib.test(m[1])) return [...p, m[1]].map((f) => path.relative(ROOT, f));
      const next = find(p[p.length - 1], m[1]);
      if (next && !seen.has(next)) { seen.add(next); queue.push([...p, next]); }
    }
  }
  return null;
}

describe("page guards", () => {
  it("micro et caméra permis pour le site lui-même", () => {
    const c = readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    expect(c).toContain("microphone=(self)");
    expect(c).toContain("camera=(self)");
  });
  it.each(["app/page.tsx", "components/social/post-card.tsx", "components/messages/chat-room.tsx"])("%s : pas de librairie blockchain au chargement", (f) => {
    expect(pathTo(f, /^(@solana\/|viem)/)).toBeNull();
  });
  it("la recherche marche (le module d'achat, lui, en a besoin)", () => { expect(pathTo("components/swap/swap-box.tsx", /^@solana\//)).not.toBeNull(); });
});
