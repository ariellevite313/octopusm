"use client";

/** $AURA : une ligne sous la recharge ; un appui ouvre les détails (jeu en ligne, jeux gratuits, wallet, risques). */
import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useT } from "@/lib/i18n";
import { LOCALES, T } from "@/lib/i18n-mark";
import { ONLINE_AURA } from "@/lib/games";

const ITEMS: [string, string][] = [
  [T("Online games"), T("The {n} $AURA are only for games played online with other people. The game checks that they are in your wallet.")],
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
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-3 px-1 text-left text-[14px] font-semibold text-foreground">
        {tr("$AURA is for playing, not for investing")}<ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 px-1 pb-1 pt-1">
          {ITEMS.map(([title, text]) => (
            <p key={title} className="text-[14px] leading-snug text-muted-foreground"><b className="block font-semibold text-foreground">{tr(title)}</b>{tr(text, { n: ONLINE_AURA.toLocaleString(LOCALES[lang]) })}</p>
          ))}
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold text-foreground">
            <Link href="/policy#aura" className={link}>{tr("Rules")}</Link>
            {tokenPage && <Link href={tokenPage} className={link}>{tr("OM token page")}</Link>}
            <Link href="/privacy" className={link}>{tr("Privacy Policy")}</Link>
            <Link href="/faq" className={link}>{tr("FAQ")}</Link>
          </p>
        </div>
      )}
    </div>
  );
}
