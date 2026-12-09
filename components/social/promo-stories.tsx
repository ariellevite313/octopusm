"use client";

/**
 * Annonces d'OM (parrainage, token, marchés, hackathon, tâches) en plein écran, comme l'ancien tutoriel :
 * barres de progression en haut, grande carte, titre, texte et bouton. Une fois par jour au plus,
 * sur le fil, quand les fenêtres de bienvenue et la découverte sont terminées.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { useSlides } from "./feed-promo-carousel";

const LAST_KEY = "om_promo_stories_last";
const EVERY = 24 * 60 * 60 * 1000;
const DURATION = 6500;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

export function PromoStories() {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated, walletAddress } = useAuth();
  const slides = useSlides();
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [tick, setTick] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = setInterval(() => {
      if (Date.now() - Number(read(LAST_KEY) ?? 0) < EVERY) { clearInterval(id); return; }
      if (read("om_age_ok_v1") !== "1") return;
      if (walletAddress && (read(`onboarding_seen_${walletAddress}`) !== "1" || read(`om_tour_v2_${walletAddress}`) !== "1")) return;
      if (document.querySelector('[role="dialog"]')) return;
      clearInterval(id);
      try { localStorage.setItem(LAST_KEY, String(Date.now())); } catch { /* stockage indisponible */ }
      setI(0); setOpen(true);
    }, 2500);
    return () => clearInterval(id);
  }, [walletAddress]);

  const n = slides.length;
  const last = i === n - 1;
  useEffect(() => {
    if (!open || last) return;
    timer.current = setTimeout(() => setI((k) => Math.min(k + 1, n - 1)), DURATION);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [open, i, tick, last, n]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  const s = slides[i];
  const Icon = s.icon;
  const go = (k: number) => { setI(Math.max(0, Math.min(n - 1, k))); setTick((t) => t + 1); };
  const close = () => setOpen(false);
  const act = () => {
    close();
    if (!isAuthenticated && s.needsWallet) window.dispatchEvent(new CustomEvent("open-wallet-connect"));
    else router.push(s.href);
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex justify-center bg-background md:items-center md:bg-black/70 md:p-6 md:backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={tr("News")}>
      <style>{`@keyframes omstory{from{width:0}to{width:100%}}`}</style>
      <div className="flex h-full w-full max-w-[440px] flex-col bg-background px-4 pb-5 pt-3 md:h-[820px] md:max-h-full md:rounded-[32px] md:border md:border-border">
        {/* Grande carte : toucher à gauche = retour, à droite = suivant */}
        <div className="relative flex h-[58%] shrink-0 flex-col overflow-hidden rounded-[30px] bg-[#16161c] px-5 pb-6 pt-4 text-white">
          <div className="flex gap-1.5">
            {slides.map((_, k) => (
              <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                {k < i && <span className="block h-full w-full bg-white" />}
                {k === i && <span key={`${i}-${tick}`} className="block h-full bg-white" style={last ? { width: "100%" } : { animation: `omstory ${DURATION}ms linear forwards` }} />}
              </span>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-white/70">{s.live}</span>
            <button onClick={close} aria-label={tr("Close")} className="relative z-10 flex size-9 items-center justify-center rounded-full bg-white/10 text-white"><X className="size-5" /></button>
          </div>
          <div className="relative flex flex-1 items-center justify-center">
            <div key={i} className="flex flex-col items-center animate-in fade-in zoom-in-95 duration-500">
              <span className="flex size-[132px] items-center justify-center rounded-full bg-white text-black shadow-[0_12px_40px_rgba(0,0,0,.45)]"><Icon className="size-14" strokeWidth={2} /></span>
            </div>
          </div>
          <button aria-label={tr("Back")} onClick={() => go(i - 1)} className="absolute bottom-0 left-0 top-16 w-1/3" />
          <button aria-label={tr("Next")} onClick={() => (last ? undefined : go(i + 1))} className="absolute bottom-0 right-0 top-16 w-1/3" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-5 text-center">
          <p className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground">{s.title}</p>
          <p className="mx-auto mt-2.5 max-w-[360px] text-[16px] leading-relaxed text-muted-foreground">{s.text}</p>
        </div>
        <div className="mt-3 shrink-0 space-y-2.5">
          <button onClick={act} className="h-14 w-full rounded-full bg-foreground text-[17px] font-bold text-background">{!isAuthenticated && s.needsWallet ? tr("Connect to start") : s.cta}</button>
          <button onClick={() => (last ? close() : go(i + 1))} className="h-14 w-full rounded-full bg-muted text-[17px] font-bold text-foreground">{last ? tr("Close") : tr("Next")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
