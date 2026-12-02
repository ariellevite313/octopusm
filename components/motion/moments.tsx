"use client";
/**
 * Petites animations d'interface d'OM, adaptées de UI Moments (github.com/guanmo-ai/ui-moments, licence MIT, © 2026 guanmo-ai) :
 *  - BurstHeart : cœur qui rebondit avec un anneau et des étincelles quand on like
 *  - RollingNumber : chiffre qui roule vers le haut ou le bas quand il change
 *  - CopyGlyph : l'icône « copier » se change en coche dessinée
 *  - swingBell : la cloche se balance quand on active une alerte
 *  - Segmented : choix en pastille qui glisse jusqu'à l'option choisie
 *  - PulseDots : trois points qui respirent pendant un chargement
 * Rien ne bouge si l'appareil demande moins d'animations.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";

const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const SPRING = "cubic-bezier(.2,.9,.3,1.12)";

/** Cœur du like : rebond, anneau et 8 étincelles au moment du like. */
export function BurstHeart({ liked, size = 24, color = "#f43f5e", className = "", strokeWidth = 1.9 }: { liked: boolean; size?: number; color?: string; className?: string; strokeWidth?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = box.current;
    if (!el || calm()) return;
    const heart = el.querySelector("svg");
    heart?.animate(liked ? [{ scale: "1" }, { scale: ".7" }, { scale: "1.28" }, { scale: ".95" }, { scale: "1" }] : [{ scale: "1" }, { scale: ".82" }, { scale: "1" }], { duration: liked ? 520 : 240, easing: "ease-out" });
    if (!liked) return;
    el.querySelector<HTMLElement>("[data-ring]")?.animate([{ scale: ".4", opacity: .9 }, { scale: "1.6", opacity: 0 }], { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)" });
    el.querySelectorAll<HTMLElement>("[data-spark]").forEach((s, i, all) => {
      const a = (i / all.length) * Math.PI * 2 + 0.2, d = (i % 2 ? 0.72 : 0.92) * size;
      s.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }], { duration: 560, delay: 60, easing: "cubic-bezier(.15,.75,.3,1)" });
    });
  }, [liked, size]);
  return (
    <span ref={box} className={`relative inline-grid place-items-center ${className}`} style={{ width: size, height: size }}>
      <span data-ring aria-hidden className="pointer-events-none absolute -inset-1 rounded-full opacity-0" style={{ border: `2px solid ${color}` }} />
      {Array.from({ length: 8 }, (_, i) => (
        <i key={i} data-spark aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 rounded-full opacity-0" style={{ width: i % 2 ? 4 : 6, height: i % 2 ? 4 : 6, margin: i % 2 ? -2 : -3, background: i % 2 ? "currentColor" : color }} />
      ))}
      <Heart style={{ width: size, height: size, color: liked ? color : undefined }} fill={liked ? color : "none"} strokeWidth={liked ? 0 : strokeWidth} />
    </span>
  );
}

/** Nombre qui roule : l'ancien sort par le haut (ou le bas) pendant que le nouveau entre. */
export function RollingNumber({ value, format = (n: number) => String(n), className = "" }: { value: number; format?: (n: number) => string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  const [shown, setShown] = useState(value);
  useLayoutEffect(() => {
    if (value === prev.current) return;
    const up = value > prev.current;
    const old = format(prev.current);
    prev.current = value;
    setShown(value);
    const el = box.current;
    if (!el || calm()) return;
    const ghost = document.createElement("span");
    ghost.textContent = old;
    ghost.style.gridArea = "1 / 1";
    el.append(ghost);
    const roll = { duration: 380, easing: SPRING };
    el.firstElementChild?.animate([{ transform: `translateY(${up ? 100 : -100}%)`, opacity: .2 }, { transform: "none", opacity: 1 }], roll);
    ghost.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${up ? -100 : 100}%)`, opacity: .2 }], roll).onfinish = () => ghost.remove();
  }, [value, format]);
  return <span ref={box} className={`inline-grid overflow-hidden tabular-nums ${className}`}><span style={{ gridArea: "1 / 1" }}>{format(shown)}</span></span>;
}

/** Icône copier qui devient une coche tracée quand done est vrai. */
export function CopyGlyph({ done, className = "size-4" }: { done: boolean; className?: string }) {
  return (
    <span className={`relative inline-grid ${className}`} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="size-full transition-[opacity,scale] duration-300" style={{ gridArea: "1 / 1", opacity: done ? 0 : 1, scale: done ? ".4" : "1" }}>
        <rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 0 1 2-2h8" />
      </svg>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="size-full" style={{ gridArea: "1 / 1" }}>
        <path d="M5 12.5l4.5 4.5L19 7.5" style={{ strokeDasharray: 22, strokeDashoffset: done ? 0 : 22, transition: "stroke-dashoffset .35s cubic-bezier(.2,.8,.2,1) .1s" }} />
      </svg>
    </span>
  );
}

/** Bouton copier : copie le texte, l'icône devient une coche pendant 1,6 s. */
export function useCopied(): [boolean, (text: string) => Promise<boolean>] {
  const [done, setDone] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); } catch { return false; }
    setDone(true);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setDone(false), 1600);
    return true;
  }
  return [done, copy];
}

/** Balancement de la cloche (alerte activée). À appeler avec le bouton ou l'icône. */
export function swingBell(el: Element | null) {
  if (!el || calm()) return;
  const svg = el.tagName.toLowerCase() === "svg" ? el : el.querySelector("svg");
  (svg as SVGElement | null)?.animate([0, 18, -15, 11, -7, 3, 0].map((d) => ({ rotate: `${d}deg` })), { duration: 760, easing: "ease-out" });
}

/** Choix en pastille : la pastille glisse jusqu'à l'option choisie. */
export function Segmented<T extends string>({ value, options, onChange, className = "", size = "md" }: {
  value: T; options: readonly { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; className?: string; size?: "sm" | "md";
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-v="${CSS.escape(value)}"]`);
    if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    const ro = new ResizeObserver(() => { const e = box.current?.querySelector<HTMLElement>(`[data-v="${CSS.escape(value)}"]`); if (e) setPill({ left: e.offsetLeft, width: e.offsetWidth }); });
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [value, options.length]);
  const h = size === "sm" ? "h-8 text-[12px] px-3" : "h-10 text-sm px-4";
  return (
    <div ref={box} className={`relative flex gap-0.5 rounded-full bg-muted p-1 ${className}`}>
      {pill && <span aria-hidden className="absolute bottom-1 top-1 rounded-full bg-background shadow-sm transition-[left,width] duration-300" style={{ left: pill.left, width: pill.width, transitionTimingFunction: SPRING }} />}
      {options.map((o) => (
        <button key={o.value} data-v={o.value} onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`relative z-[1] flex-1 whitespace-nowrap rounded-full font-bold transition-colors ${h} ${value === o.value ? "text-foreground" : "text-muted-foreground"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Trois points qui respirent (chargement court). */
export function PulseDots({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} role="status" aria-label="Loading">
      {[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-current motion-safe:animate-[om-pulse-dot_1s_ease-in-out_infinite]" style={{ animationDelay: `${i * 0.15}s` }} />)}
    </span>
  );
}

/** Quand le nombre augmente : la pastille saute (badge du panier de UI Moments). Renvoie la ref à poser sur la pastille. */
export function usePopOnIncrease<T extends HTMLElement>(count: number, onUp?: () => void) {
  const ref = useRef<T>(null);
  const prev = useRef(count);
  useEffect(() => {
    const up = count > prev.current;
    prev.current = count;
    if (!up || calm()) return;
    ref.current?.animate([{ scale: "1" }, { scale: "1.45" }, { scale: ".9" }, { scale: "1.08" }, { scale: "1" }], { duration: 560, easing: "ease-out" });
    onUp?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);
  return ref;
}

/** Pastille de nombre qui saute quand le nombre augmente. */
export function PopBadge({ count, className = "" }: { count: number; className?: string }) {
  const ref = usePopOnIncrease<HTMLSpanElement>(count);
  return <span ref={ref} className={className}>{count > 99 ? "99+" : count}</span>;
}
