"use client";

/** Badge du niveau de gains (menu et profil) : ouvre la page des niveaux. Sans niveau, visible seulement pour soi, en gris. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { EARNING_LEVELS } from "@/lib/earning-levels";

const seen = new Map<string, { level: number; at: number }>();

export function LevelBadge({ wallet, size = 34, mine = false, onClick }: { wallet: string; size?: number; mine?: boolean; onClick?: () => void }) {
  const { tr } = useT();
  const [level, setLevel] = useState<number | null>(seen.get(wallet)?.level ?? null);
  useEffect(() => {
    const c = seen.get(wallet);
    if (c && Date.now() - c.at < 5 * 60_000) { setLevel(c.level); return; }
    let off = false;
    fetch(`/api/levels?wallet=${encodeURIComponent(wallet)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && !off) { seen.set(wallet, { level: j.level, at: Date.now() }); setLevel(j.level); } }).catch(() => {});
    return () => { off = true; };
  }, [wallet]);
  if (level === null || (level < 0 && !mine)) return null;
  const name = EARNING_LEVELS[level]?.name;
  return (
    <Link href="/levels" onClick={onClick} aria-label={name ? tr("Level {name}", { name }) : tr("My level")} title={name} className="shrink-0 transition-transform active:scale-95">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/levels/${Math.max(0, level)}.webp`} alt="" width={size} height={size} style={{ width: size, height: size, ...(level < 0 ? { filter: "grayscale(1)", opacity: 0.5 } : {}) }} />
    </Link>
  );
}
