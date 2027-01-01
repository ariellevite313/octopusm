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
  const amount = HACKATHON.maxPrizeUsdc.toLocaleString(lang);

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

  const start = [
    ["/launchpad/create", tr("Launch a token"), tr("In a few minutes, on Solana or Arc")],
    ["/prediction", tr("Predict"), tr("Sport, crypto, news: give your answer")],
    ...(live ? [["/hackathon", tr("Join the hackathon"), tr("Until {date}. Up to {amount} USDC to win.", { date: end, amount })]] : []),
  ] as [string, string, string][];

  return (
    <section aria-labelledby="om-welcome" className="relative mx-auto max-w-xl border-b border-border px-4 pb-3 pt-5">
      <button type="button" aria-label={tr("Close")} onClick={() => { write(OFF); setOff({ ...off, card: true }); }} className="absolute right-1 top-2 flex size-11 items-center justify-center text-muted-foreground hover:text-foreground rtl:left-1 rtl:right-auto"><X className="size-5" /></button>
      <h2 id="om-welcome" className="text-balance pr-10 text-[26px] font-extrabold leading-[1.12] tracking-tight text-foreground rtl:pl-10 rtl:pr-0">{tr("Launch tokens, predict events and talk about it in one place.")}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{X_LOGIN_ENABLED ? tr("No wallet needed to start: sign in with X and one is created for you.") : tr("Connect your wallet to post, launch and predict.")}</p>
      <div className="mt-4 flex gap-2">
        {X_LOGIN_ENABLED && (
          <button type="button" onClick={() => openSignIn("x")} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-4 text-[15px] font-bold text-background hover:opacity-90"><XLogo className="size-4 shrink-0" />{tr("Continue with X")}</button>
        )}
        <button type="button" onClick={() => openSignIn()} className={`flex h-12 flex-1 items-center justify-center rounded-full px-4 text-[15px] font-bold ${X_LOGIN_ENABLED ? "border border-border text-foreground hover:bg-muted" : "bg-foreground text-background hover:opacity-90"}`}>{X_LOGIN_ENABLED ? tr("I have a wallet") : tr("Connect wallet")}</button>
      </div>
      <ul className="mt-3 divide-y divide-border">
        {start.map(([href, label, sub]) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold text-foreground">{label}</span><span className="block text-[13px] text-muted-foreground">{sub}</span></span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
