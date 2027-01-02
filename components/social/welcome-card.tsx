"use client";

/**
 * Haut de l'accueil pour un visiteur pas encore connecté : ce qu'est OMdotfun en une phrase, la connexion avec X,
 * et par où commencer. Une fois connecté (ou la croix touchée), il ne reste que la ligne du hackathon tant qu'il est ouvert.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, X } from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { HACKATHON, hackathonPhase } from "@/lib/hackathon/config";
import { X_LOGIN_ENABLED, XLogo } from "@/components/auth/x-login";
import { OmeroLive } from "@/components/shared/omero-live";
import { openSignIn } from "@/lib/wallet/open-sign-in";

const OFF = "om_welcome_off", HACK_OFF = "om_hackathon_line_off";
const read = (k: string) => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
const write = (k: string) => { try { localStorage.setItem(k, "1"); } catch { /* stockage indisponible */ } };

export function WelcomeCard() {
  const { tr, lang } = useT();
  const { isAuthenticated, isLoading } = useAuth();
  const q = useSearchParams();
  const [off, setOff] = useState<{ card: boolean; hack: boolean } | null>(null);
  useEffect(() => { setOff({ card: read(OFF), hack: read(HACK_OFF) }); }, []);
  if (!off || isLoading || q.get("tag") || q.get("cashtag")) return null;

  const live = hackathonPhase() === "live";
  const end = new Date(HACKATHON.endsAt).toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: "UTC" });

  if (isAuthenticated || off.card) {
    if (!live || off.hack) return null;
    return (
      <div className="mx-auto flex max-w-xl items-center border-b border-border">
        <Link href="/hackathon" className="flex min-w-0 flex-1 items-center gap-2 py-3 pl-4 text-[14px] hover:bg-muted/40">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-up" />
          <span className="truncate"><b className="font-bold text-foreground">{HACKATHON.name}</b> <span className="text-muted-foreground">{tr("until {date}", { date: end })}</span></span>
          <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
        <button type="button" aria-label={tr("Close")} onClick={() => { write(HACK_OFF); setOff({ ...off, hack: true }); }} className="flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
    );
  }

  const days = Math.max(1, Math.ceil((Date.parse(HACKATHON.endsAt) - Date.now()) / 86_400_000));
  const close = () => { write(OFF); setOff({ ...off, card: true }); };

  return (
    <section aria-labelledby="om-welcome" className="mx-auto max-w-xl border-b border-border pb-5">
      {/* Haut : le même champ de points que la page du hackathon, un grand titre et Omero qui salue, posé sur les boutons */}
      <div className="relative isolate overflow-hidden px-4 pt-7">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_85%_90%_at_88%_55%,#000_0%,transparent_100%)]">
          <div className="om-dots absolute inset-0 opacity-50" style={{ backgroundImage: "radial-gradient(circle, currentColor 1.1px, transparent 1.6px)", backgroundSize: "9px 9px", color: "var(--muted-foreground)" }} />
          <div className="om-dots-wave absolute inset-0" style={{ backgroundImage: "radial-gradient(circle, currentColor 1.5px, transparent 2.1px)", backgroundSize: "9px 9px", color: "var(--foreground)" }} />
        </div>
        <button type="button" aria-label={tr("Close")} onClick={close} className="absolute right-1 top-1 z-20 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground rtl:left-1 rtl:right-auto"><X className="size-5" /></button>
        <div className="flex min-h-[292px] sm:min-h-[330px]">
          <div className="relative z-10 flex max-w-[62%] flex-col">
            <h2 id="om-welcome" className={`font-extrabold tracking-tight text-foreground ${["es", "pt", "ru", "tr"].includes(lang) ? "text-[clamp(32px,9.5vw,56px)]" : "text-[clamp(42px,12.6vw,72px)]"} ${lang === "ar" ? "leading-[1.22]" : "leading-[0.98]"}`}>
              <span className="block">{tr("Launch.")}</span><span className="block">{tr("Predict.")}</span><span className="block text-muted-foreground">{tr("Share.")}</span>
            </h2>
            <p className="mt-4 max-w-[11.5em] sm:max-w-[17em] text-[15px] leading-relaxed text-muted-foreground">{tr("Tokens, predictions and a community, on Solana and Arc.")}</p>
          </div>
          <OmeroLive className="!absolute bottom-0 right-0 h-[268px] sm:right-6 sm:h-[318px] rtl:left-0 rtl:right-auto" />
        </div>
      </div>

      {/* Mêmes boutons que la page du hackathon : plein, puis contour */}
      <div className="relative z-10 flex flex-col gap-3 px-4 sm:flex-row">
        {X_LOGIN_ENABLED && (
          <button type="button" onClick={() => openSignIn("x")} className="flex h-12 items-center justify-center gap-2.5 rounded-2xl bg-foreground px-8 text-[15px] font-bold text-background sm:flex-1"><XLogo className="size-4 shrink-0" />{tr("Continue with X")}</button>
        )}
        <button type="button" onClick={() => openSignIn()} className={`flex h-12 items-center justify-center rounded-2xl px-8 text-[15px] font-bold sm:flex-1 ${X_LOGIN_ENABLED ? "border border-border text-foreground hover:bg-muted" : "bg-foreground text-background"}`}>{X_LOGIN_ENABLED ? tr("I have a wallet") : tr("Connect wallet")}</button>
      </div>
      {X_LOGIN_ENABLED && <p className="mt-3 px-4 text-center text-[13px] text-muted-foreground">{tr("No wallet? One is created for you.")}</p>}

      {/* Par où commencer : trois affiches avec les vrais éléments d'OM */}
      <div data-hscroll className="mt-5 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:overflow-visible [&::-webkit-scrollbar]:hidden">
        {live && (
          <Poster href="/hackathon" big="100K" sub={tr("USDC to win")} label={tr("Hackathon")} note={tr("{n} days left", { n: days })}>
            <Img src="/profile/royal-crown.png" className="right-3 top-3 w-[92px] story-float2" />
            <Img src="/usdc-coin.png" className="right-[92px] top-[62px] size-12 -rotate-12 story-float" />
          </Poster>
        )}
        <Poster href="/launchpad/create" big={"\u200E2 min"} sub={tr("to launch a token")} label={tr("Launch a token")} note="Solana · Arc">
          <Img src="/doge.png" className="right-[70px] top-3 size-11 rounded-full object-cover story-float" />
          <Img src="/warren.png" className="right-3 top-2 size-14 rounded-full object-cover story-float2" />
          <Img src="/pepe.png" className="right-9 top-[58px] size-12 rounded-full object-cover story-float" />
        </Poster>
        <Poster href="/prediction" big={tr("Yes / No")} sub={tr("give your answer")} label={tr("Predict")} note={tr("Sport · Crypto · News")}>
          <div aria-hidden className="story-float2 absolute inset-x-3 top-3 rotate-[-4deg] rounded-[16px] bg-white/[.09] p-2.5">
            <p className="flex items-center gap-2 text-[12px] font-bold leading-tight">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/bitcoin.png" alt="" className="size-6 rounded-full" />BTC &gt; $150K?</p>
            <div className="mt-2 flex h-7 overflow-hidden rounded-full text-[11px] font-bold"><span className="flex w-3/5 items-center justify-center bg-white text-black">{tr("Yes")}</span><span className="flex flex-1 items-center justify-center bg-white/15">{tr("No")}</span></div>
          </div>
        </Poster>
      </div>
    </section>
  );
}

// eslint-disable-next-line @next/next/no-img-element
const Img = ({ src, className }: { src: string; className: string }) => <img src={src} alt="" aria-hidden className={`pointer-events-none absolute select-none ${className}`} />;

function Poster({ href, big, sub, label, note, children }: { href: string; big: string; sub: string; label: string; note: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group w-[168px] shrink-0 snap-start sm:w-auto">
      <div className="story-cover relative h-[204px] overflow-hidden rounded-[24px] text-white transition-transform group-active:scale-[.98]">
        {children}
        <div className="absolute inset-x-3.5 bottom-3.5">
          <p dir="auto" className={`num whitespace-nowrap font-black leading-none tracking-[-.045em] rtl:text-right ${big.length > 10 ? "text-[24px]" : big.length > 8 ? "text-[31px]" : "text-[34px]"}`}>{big}</p>
          <p className="mt-1 text-[13px] font-semibold text-white/70">{sub}</p>
        </div>
      </div>
      <p className="mt-2 text-[15px] font-bold text-foreground">{label}</p>
      <p className="text-[13px] text-muted-foreground">{note}</p>
    </Link>
  );
}
