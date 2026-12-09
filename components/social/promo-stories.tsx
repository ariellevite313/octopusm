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

/* ── Couvertures : grandes affiches faites avec les vrais éléments d'OM ── */
// eslint-disable-next-line @next/next/no-img-element
const Img = ({ src, className, style }: { src: string; className: string; style?: React.CSSProperties }) => <img src={src} alt="" aria-hidden className={`pointer-events-none absolute select-none ${className}`} style={style} />;
const Big = ({ children, sub }: { children: React.ReactNode; sub: string }) => (
  <div className="sc-big absolute bottom-0 left-0 z-10">
    <p className="num text-[64px] font-black leading-[.9] tracking-[-.04em]">{children}</p>
    <p className="mt-2 text-[15px] font-semibold text-white/70">{sub}</p>
  </div>
);
function Cover({ href, live }: { href: string; live: string }) {
  if (href.startsWith("/dashboard/referrals")) return (
    <>
      <Img src="/omero-stand.png" className="-right-1 top-1 h-[92%] story-float" />
      <Img src="/bonbon-orange.png" className="left-3 top-6 h-14 -rotate-12 story-float2" />
      <Big sub={live}>10%</Big>
    </>
  );
  if (href.includes("tip=warren")) return (
    <>
      <Img src="/warren.png" className="inset-x-0 top-[4%] mx-auto h-[52%] drop-shadow-[0_20px_40px_rgba(201,162,60,.35)] story-float" />
      <Img src="/warren.png" className="left-[6%] top-[46%] h-14 -rotate-12 opacity-90 story-float2" />
      <Img src="/warren.png" className="right-[6%] top-[8%] h-12 rotate-12 opacity-90 story-float2" />
      <Big sub={live}>0%</Big>
    </>
  );
  if (href.startsWith("/packs")) return (
    <>
      {/* Les sachets en éventail, comme une main de cartes */}
      {[["black", -24, "-30%", 1], ["blue", -12, "-15%", 2], ["red", 0, "0%", 4], ["yellow", 12, "15%", 3], ["green", 24, "30%", 2]].map(([c, r, x, z]) => (
        <Img key={c as string} src={`/packs/${c}.webp`} className="left-1/2 top-0 h-[60%] w-auto drop-shadow-[0_18px_30px_rgba(0,0,0,.55)]"
          style={{ transform: `translateX(calc(-50% + ${x})) rotate(${r}deg)`, transformOrigin: "50% 120%", zIndex: z as number }} />
      ))}
      <Big sub={live}>10x</Big>
    </>
  );
  if (href.startsWith("/launchpad")) return (
    <>
      {[["/doge.png", "left-[8%] top-[6%] size-16"], ["/pepe.png", "right-[10%] top-[2%] size-20"], ["/warren.png", "left-[40%] top-[20%] size-24"], ["/solana.png", "right-[4%] top-[38%] size-14"], ["/octo-coin.png", "left-[12%] top-[38%] size-14"]].map(([src, c], k) => (
        <Img key={src} src={src} className={`${c} rounded-full object-cover shadow-[0_14px_40px_rgba(0,0,0,.5)] ${k % 2 ? "story-float" : "story-float2"}`} />
      ))}
      <Big sub={/\d/.test(live) ? live.replace(/^\d+\s*/, "") : live}>{/\d/.test(live) ? live.replace(/\D+/g, "") : "2 min"}</Big>
    </>
  );
  if (href.startsWith("/pools")) return (
    <>
      <div className="absolute inset-x-1 top-3 rotate-[-4deg] rounded-[20px] bg-white/[.07] p-4 ring-1 ring-white/10 backdrop-blur-sm story-float2">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bitcoin.png" alt="" className="size-9 rounded-full" />
          <p className="text-[15px] font-bold leading-tight">BTC above $150K?</p>
        </div>
        <div className="mt-3 flex h-9 overflow-hidden rounded-full text-[13px] font-bold">
          <span className="flex w-1/2 items-center justify-center bg-white text-black">Yes</span>
          <span className="flex flex-1 items-center justify-center bg-white/15">No</span>
        </div>
      </div>
      <Img src="/usdc-coin.png" className="right-2 top-[44%] size-16 story-float" />
      <Big sub={live}>Yes / No</Big>
    </>
  );
  if (href.startsWith("/hackathon")) return (
    <>
      <Img src="/profile/royal-crown.png" className="inset-x-0 top-0 mx-auto w-[46%] story-float2" />
      <Img src="/usdc-coin.png" className="left-[6%] top-[30%] size-14 -rotate-12 story-float" />
      <Img src="/usdc-coin.png" className="right-[8%] top-[22%] size-20 rotate-12 story-float2" />
      <Big sub={`USDC · ${live}`}>100K</Big>
    </>
  );
  return (
    <>
      <div className="absolute inset-x-1 top-3 space-y-2 story-float2">
        {["Post something", "Share a market", "Invite a friend"].map((t, k) => (
          <div key={t} className="flex items-center gap-3 rounded-2xl bg-white/[.07] px-3.5 py-2.5 ring-1 ring-white/10" style={{ marginLeft: k * 10, marginRight: (2 - k) * 10 }}>
            <span className={`flex size-6 items-center justify-center rounded-full text-[13px] font-black ${k === 0 ? "bg-white text-black" : "ring-2 ring-white/30"}`}>{k === 0 ? "✓" : ""}</span>
            <span className="flex-1 text-[14px] font-semibold">{t}</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/octo-coin.png" alt="" className="size-5 rounded-full" />
          </div>
        ))}
      </div>
      <Big sub={live}>+OMERO</Big>
    </>
  );
}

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
        <div className="story-cover relative flex h-[58%] shrink-0 flex-col overflow-hidden rounded-[30px] px-5 pb-6 pt-4 text-white">
          <div className="relative z-10 flex gap-1.5">
            {slides.map((_, k) => (
              <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                {k < i && <span className="block h-full w-full bg-white" />}
                {k === i && <span key={`${i}-${tick}`} className="block h-full bg-white" style={last ? { width: "100%" } : { animation: `omstory ${DURATION}ms linear forwards` }} />}
              </span>
            ))}
          </div>
          <div className="relative z-10 mt-4 flex items-center justify-between">
            <span className="flex items-center gap-2 text-[13px] font-semibold text-white/80">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/omdot-icon.png" alt="" className="size-6 rounded-full" />OMdot.fun
            </span>
            <button onClick={close} aria-label={tr("Close")} className="relative z-10 flex size-9 items-center justify-center rounded-full bg-white/10 text-white"><X className="size-5" /></button>
          </div>
          <div key={i} className="sc relative flex flex-1">
            <Cover href={s.href} live={s.live} />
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
