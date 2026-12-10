"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Animation d'avatar (débloquée avec le solde Omero) et couronne royale en option.
 * Le dessin vient de public/profile/anims.json, pensé pour une boîte de 360 px avec l'avatar de 200 px au centre :
 * on le met à l'échelle de l'avatar. La partie « back » passe derrière l'avatar, la partie « front » devant.
 * Avec la couronne, l'avatar prend un effet de boule.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { AnimId } from "@/lib/profile-anims";

type Part = { edge: string; glow: string; back: string; front: string };
let cache: Promise<Record<string, Part>> | null = null;
function loadAnims() {
  if (!cache) cache = fetch("/profile/anims.json").then((r) => r.json()).catch(() => { cache = null; return {}; });
  return cache;
}

export function ProfileAnim({ anim, crown = false, size, children }: { anim: AnimId | null; crown?: boolean; size: number; children: React.ReactNode }) {
  const [parts, setParts] = useState<Record<string, Part> | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  useEffect(() => { if (anim) loadAnims().then(setParts); }, [anim]);
  // Hors de l'écran, l'animation se met en pause (sinon chaque avatar du fil redessine en continu)
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !anim || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("oma-off", !e.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, [anim]);
  const p = anim ? parts?.[anim] : null;
  const k = size / 200;
  const layer = (html: string, z: number) => (
    <span aria-hidden className="pointer-events-none absolute" style={{ left: -80 * k, top: -80 * k, width: 360, height: 360, transform: `scale(${k})`, transformOrigin: "0 0", zIndex: z }}
      dangerouslySetInnerHTML={{ __html: html.replaceAll("__UID__", uid) }} />
  );
  return (
    <span ref={box} className="oma relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {p && layer(p.back, 0)}
      <span data-oma={uid} className="relative z-[1] inline-flex rounded-full" style={p ? { boxShadow: `0 0 0 ${Math.max(1, 1.2 * k)}px ${p.edge}, 0 0 ${40 * k}px ${p.glow}` } : undefined}>
        {children}
        {crown && (
          <>
            <style>{`[data-oma="${uid}"] img{filter:url(#omsphere${uid})}`}</style>
            <svg width="0" height="0" className="absolute" aria-hidden>
              <filter id={`omsphere${uid}`} x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
                <feImage href="/profile/sphere-map.png" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="m" />
                <feDisplacementMap in="SourceGraphic" in2="m" scale="0.5" xChannelSelector="R" yChannelSelector="G" />
              </filter>
            </svg>
            <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle at 36% 30%,transparent 0%,transparent 38%,rgba(10,5,30,0.28) 62%,rgba(10,5,30,0.7) 86%,rgba(5,0,20,0.88) 100%)", boxShadow: "inset 10px 12px 22px rgba(255,255,255,0.28),inset -14px -18px 30px rgba(0,0,0,0.5)" }} />
            <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ background: "radial-gradient(ellipse 60% 22% at 58% 95%,rgba(255,255,255,0.32),transparent 70%),radial-gradient(circle at 31% 23%,rgba(255,255,255,0.95) 0%,rgba(255,255,255,0.45) 6%,rgba(255,255,255,0.12) 16%,transparent 28%)" }} />
          </>
        )}
      </span>
      {p && layer(p.front, 2)}
      {crown && (
        <span aria-hidden className="pointer-events-none absolute" style={{ left: -80 * k, top: -80 * k, width: 360, height: 360, transform: `scale(${k})`, transformOrigin: "0 0", zIndex: 3 }}>
          <span className="absolute" style={{ left: 83, top: 45, width: 132, transform: "rotate(-21deg)", transformOrigin: "5.5% 99.5%", filter: "drop-shadow(0 0 16px rgba(251,191,36,0.45)) drop-shadow(0 6px 10px rgba(0,0,0,0.4))" }}>
            <img className="oma-bob block" src="/profile/royal-crown.png" alt="" style={{ width: 132, height: "auto" }} />
          </span>
        </span>
      )}
    </span>
  );
}
