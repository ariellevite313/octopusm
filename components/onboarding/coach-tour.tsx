"use client";

/**
 * Découverte d'OM en bulles (comme Trust Wallet) : une bulle pointe chaque bouton du menu, l'un après l'autre,
 * avec un petit visuel, un titre et une phrase. Montrée une fois par compte (gardé sur l'appareil).
 * Les boutons visés portent data-tour="…" ; une étape dont le bouton n'est pas visible est sautée.
 */
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { BarChart2, MessageSquare, Search, Trophy, User } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";
import { PawIcon } from "@/components/shared/paw-icon";

const AGE_KEY = "om_age_ok_v1";
const seenKey = (w: string) => `om_tour_v2_${w}`;
const read = (k: string) => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
const save = (k: string) => { try { localStorage.setItem(k, "1"); } catch { /* stockage indisponible */ } };

function TerminalGlyph({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4.5 5.5l5.5 5.5-5.5 5.5" /><path d="M12.5 18.5h7.5" /></svg>;
}

type Step = { id: string; icon: React.ReactNode; title: string; text: string };
const STEPS: Step[] = [
  { id: "feed", icon: <MessageSquare className="size-8" strokeWidth={2.2} />, title: T("Your feed"), text: T("Posts, tips and squads from the people you follow. Tap a coin to tip in $WARREN.") },
  { id: "terminal", icon: <TerminalGlyph className="size-8" />, title: T("Trade in the Terminal"), text: T("Buy and sell any Solana token, with quick buy, limit orders and TWAP.") },
  { id: "leaderboard", icon: <Trophy className="size-8" strokeWidth={2.2} />, title: T("Climb the leaderboard"), text: T("Every trade and prediction counts. The best earn Omero every week.") },
  { id: "markets", icon: <BarChart2 className="size-8" strokeWidth={2.2} />, title: T("Prediction markets"), text: T("Predict crypto, sports and more. Create your own market and share it.") },
  { id: "create", icon: <PawIcon className="size-8" />, title: T("Create in one tap"), text: T("Post, launch a token, create a market or a squad from the paw.") },
  { id: "search", icon: <Search className="size-8" strokeWidth={2.2} />, title: T("Search everything"), text: T("Find people, tokens, markets and posts.") },
  { id: "menu", icon: <User className="size-8" strokeWidth={2.2} />, title: T("Everything else is here"), text: T("Your wallet, your profile, Packs, Squads, Support OM and settings.") },
];

type Box = { x: number; y: number; w: number; h: number };
function findTarget(id: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`));
  return all.find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; }) ?? null;
}

/** forceOpen : aperçu sans compte (capture d'écran), rien n'est gardé. */
export function CoachTour({ forceOpen = false }: { forceOpen?: boolean } = {}) {
  const { tr } = useT();
  const pathname = usePathname();
  const { walletAddress, isAuthenticated } = useAuth();
  const [open, setOpen] = useState(forceOpen);
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [vw, setVw] = useState(390);

  useEffect(() => {
    if (forceOpen || !isAuthenticated || !walletAddress || read(seenKey(walletAddress))) return;
    // Attend que la fenêtre d'âge et la fenêtre des tâches de bienvenue soient fermées
    const id = setInterval(() => {
      if (read(AGE_KEY) && read(`onboarding_seen_${walletAddress}`) && !read(seenKey(walletAddress)) && !document.querySelector('[role="dialog"]')) { clearInterval(id); setOpen(true); }
    }, 1500);
    return () => clearInterval(id);
  }, [isAuthenticated, walletAddress, forceOpen]);

  // Étapes dont le bouton est visible sur cet écran (téléphone ou ordinateur)
  useEffect(() => { if (open) { document.documentElement.dataset.chrome = "shown"; setSteps(STEPS.filter((s) => findTarget(s.id))); setI(0); } }, [open]);

  const measure = useCallback(() => {
    const s = steps[i]; if (!s) return;
    const el = findTarget(s.id); if (!el) return;
    const r = el.getBoundingClientRect();
    setBox({ x: r.left, y: r.top, w: r.width, h: r.height });
    setVw(window.innerWidth);
  }, [steps, i]);
  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure); window.addEventListener("scroll", measure, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [open, measure]);

  const who = walletAddress ?? (forceOpen ? "preview" : null);
  if (!open || !who || !steps.length || !box || typeof document === "undefined" || pathname === "/policy" || pathname === "/privacy") return null;
  const close = () => { if (!forceOpen) save(seenKey(who)); setOpen(false); };
  const s = steps[i];
  const last = i === steps.length - 1;
  const pad = 6;
  const W = Math.min(360, vw - 32);
  const cx = box.x + box.w / 2;
  const left = Math.max(16, Math.min(vw - 16 - W, cx - W / 2));
  const below = box.y < 280; // bouton en haut : la bulle s'affiche dessous
  const arrowX = Math.max(22, Math.min(W - 22, cx - left));

  return createPortal(
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={tr("Tour")}>
      <button aria-label={tr("Skip")} onClick={close} className="absolute inset-0 cursor-default" />
      {/* Projecteur sur le bouton présenté */}
      <div className="pointer-events-none absolute rounded-full transition-all duration-300"
        style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2, boxShadow: "0 0 0 9999px rgba(0,0,0,.62)", border: "2px solid rgba(255,255,255,.9)" }} />
      <div key={s.id} className="tour-pop absolute rounded-[26px] bg-[#14141b] p-3 text-white shadow-2xl"
        style={{ left, width: W, ...(below ? { top: box.y + box.h + pad + 16 } : { bottom: window.innerHeight - box.y + pad + 16 }) }}>
        {/* Visuel : le bouton en grand, sobre */}
        <div className="relative flex h-[150px] items-center justify-center overflow-hidden rounded-[20px]" style={{ background: "#24242c" }}>
          <div className="absolute inset-y-[46px] left-0 right-[96px] rounded-r-full bg-white/10" />
          <div className="relative ml-auto mr-[22px] flex size-[74px] items-center justify-center rounded-full bg-white text-black shadow-[0_6px_18px_rgba(0,0,0,.25)]">{s.icon}</div>
          <div className="absolute left-[34px] flex gap-7 text-white/60">
            {steps.filter((x) => x.id !== s.id).slice(0, 2).map((x) => <span key={x.id} className="[&_svg]:size-6">{x.icon}</span>)}
          </div>
        </div>
        <div className="px-2 pb-1 pt-4">
          <p className="text-[18px] font-bold">{tr(s.title)}</p>
          <p className="mt-1.5 text-[15px] leading-snug text-white/70">{tr(s.text)}</p>
          <div className="mt-4 flex items-center justify-between">
            <span className="num text-[13px] text-white/50">{i + 1}/{steps.length}</span>
            <div className="flex gap-2">
              {!last && <button onClick={close} className="h-10 rounded-full px-4 text-[14px] font-semibold text-white/70">{tr("Skip")}</button>}
              <button onClick={() => (last ? close() : setI(i + 1))} className="h-10 rounded-full bg-white px-5 text-[14px] font-bold text-black">{last ? tr("Got it") : tr("Next")}</button>
            </div>
          </div>
        </div>
        {/* Pointe vers le bouton */}
        <span className="absolute size-4 rotate-45 bg-[#14141b]" style={{ left: arrowX - 8, ...(below ? { top: -7 } : { bottom: -7 }) }} />
      </div>
    </div>,
    document.body,
  );
}
