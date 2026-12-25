"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useT } from "@/lib/i18n";
import { COLOR_MODES, useColorMode } from "@/lib/color-mode";

function useIsDark() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return { mounted, isDark: mounted && resolvedTheme === "dark", setTheme };
}

/** Bouton clair / sombre pour la barre latérale (ordinateur). */
export function ThemeSwitchRail() {
  const { tr } = useT();
  const { mounted, isDark, setTheme } = useIsDark();
  const label = isDark ? tr("Switch to light mode") : tr("Switch to dark mode");
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="flex size-11 items-center justify-center rounded-2xl text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
    >
      {/* Soleil et lune qui tournent l'un dans l'autre (UI Moments, Theme Switch) */}
      <span className="relative grid size-[20px]">
        <Sun className="size-[20px] transition-[opacity,rotate,scale] duration-500" style={{ gridArea: "1 / 1", opacity: mounted && isDark ? 1 : 0, rotate: mounted && isDark ? "0deg" : "-90deg", scale: mounted && isDark ? "1" : ".4" }} strokeWidth={1.75} />
        <Moon className="size-[20px] transition-[opacity,rotate,scale] duration-500" style={{ gridArea: "1 / 1", opacity: mounted && !isDark ? 1 : 0, rotate: mounted && !isDark ? "0deg" : "90deg", scale: mounted && !isDark ? "1" : ".4" }} strokeWidth={1.75} />
      </span>
    </button>
  );
}

/** Mode couleur pour la barre latérale (ordinateur) : chaque appui passe au mode suivant (normal, DOGE, PEPE, CLT). */
export function DogeSwitchRail() {
  const { mode, set } = useColorMode();
  const order = ["none", ...COLOR_MODES.map((m) => m.id)] as const;
  const cur = COLOR_MODES.find((m) => m.id === mode);
  const next = order[(order.indexOf(mode) + 1) % order.length];
  const label = cur ? `${cur.label} mode` : "Color mode";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => set(next)}
      className={`flex size-11 items-center justify-center rounded-2xl transition-colors hover:bg-muted/60 ${cur ? "" : "opacity-70 hover:opacity-100"}`}
      style={cur ? { boxShadow: `0 0 0 2px ${cur.color}` } : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cur?.logo ?? "/chains/dogecoin.png"} alt="" className={`size-[22px] rounded-full object-cover ${cur ? "" : "grayscale"}`} />
    </button>
  );
}
