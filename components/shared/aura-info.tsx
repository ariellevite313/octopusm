"use client";

/** $AURA : une ligne « Important » sous la recharge ; un appui ouvre une fenêtre avec les détails (jeu en ligne, jeux gratuits, wallet, risques). */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LOCALES, T } from "@/lib/i18n-mark";
import { ONLINE_AURA } from "@/lib/games";

const ITEMS: [string, string][] = [
  [T("Online games"), T("Coming soon: games played online with other people will ask for {n} $AURA in your wallet. For now, nothing is asked.")],
  [T("Free games"), T("The other games are free. You do not need $AURA to play them.")],
  [T("Your $AURA stay in your wallet"), T("They are not transferred to Sefaco or to OMdotfun. You can take them out or convert them whenever you want.")],
  [T("Not an investment"), T("Holding $AURA is like buying a game. There is no promise of gain, and its price can fall to zero.")],
  [T("Trading"), T("Trading $AURA is at the trader's own risk. Sefaco is here for the games, not for trading.")],
  [T("Ticker"), T("On Solana, $AURA appears under the ticker AURB.")],
];

export function AuraInfo({ tokenPage }: { tokenPage?: string | null }) {
  const { tr, lang } = useT();
  const [open, setOpen] = useState(false);
  const link = "underline-offset-2 hover:underline";
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="mt-2 flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left text-[15px] font-semibold text-foreground">
        {tr("Important")}<ChevronRight className="size-5 shrink-0 text-muted-foreground" />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center md:p-4" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label={tr("Important")} className="max-h-[88vh] w-full max-w-lg overflow-y-auto scrollbar-none rounded-t-[28px] border-t border-border bg-background px-5 pb-8 pt-3 md:rounded-[28px] md:border md:pb-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-[20px] font-bold text-foreground">{tr("Important")}</h2>
              <button type="button" autoFocus onClick={() => setOpen(false)} aria-label={tr("Close")} className="-mr-2 flex size-10 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:bg-muted"><X className="size-5" /></button>
            </div>
            <p className="mb-4 text-[16px] font-semibold text-foreground">{tr("$AURA is for playing, not for investing")}</p>
            <div className="space-y-4">
              {ITEMS.map(([title, text]) => (
                <p key={title} className="text-[15px] leading-snug text-muted-foreground"><b className="block font-semibold text-foreground">{tr(title)}</b>{tr(text, { n: ONLINE_AURA.toLocaleString(LOCALES[lang]) })}</p>
              ))}
            </div>
            <p className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-[14px] font-semibold text-foreground">
              <Link href="/policy#aura" className={link}>{tr("Rules")}</Link>
              {tokenPage && <Link href={tokenPage} className={link}>{tr("OM token page")}</Link>}
              <Link href="/privacy" className={link}>{tr("Privacy Policy")}</Link>
              <Link href="/faq" className={link}>{tr("FAQ")}</Link>
            </p>
          </div>
        </div>, document.body)}
    </>
  );
}
