"use client";

import { useT } from "@/lib/i18n";
import { T } from "@/lib/i18n-mark";

const RULES: { text: string; note?: string }[] = [
  { text: T("I am 18 or older, and I am not in the United Kingdom or the United States.") },
  { text: T("I follow the law of my country.") },
  { text: T("Nobody promises me money.") },
  { text: T("Nothing here is advice or an investment.") },
  { text: T("My money stays in my wallet. OM does not keep it."), note: T("Two exceptions: what I put on a prediction market, until payment or withdrawal, and the wallet I choose to give to my AI.") },
  { text: T("I only use what I can afford to lose.") },
  { text: T("I answer for my actions and for what I tell the people I invite.") },
  { text: T("OM has no physical office.") },
  { text: T("No OM team will contact you first."), note: T("Anyone who writes to you or calls you in the name of OM is pretending to be us.") },
  { text: T("I never share my secret phrase."), note: T("OM will never write to you to ask for your personal information or your wallet phrase.") },
];

const CHANNELS = [
  { name: "X", handle: "@OMdotFun", href: "https://x.com/OMdotFun" },
  { name: T("Telegram, news"), handle: "t.me/Omdotfun", href: "https://t.me/Omdotfun" },
  { name: T("Telegram, tutorials"), handle: "t.me/OmdotfunTuto", href: "https://t.me/OmdotfunTuto" },
];

/** Les règles à retenir, en grand, posées directement sur le fond : politique et guide. */
export function KnowByHeart({ className = "" }: { className?: string }) {
  const { tr } = useT();
  return (
    <section className={className}>
      <h2 className="text-[26px] font-extrabold leading-tight text-foreground">{tr("Know these by heart")}</h2>
      <ol className="mt-4">
        {RULES.map((r, i) => (
          <li key={r.text} className="flex items-baseline gap-3 border-t border-border py-3.5 first:border-t-0">
            <span className="w-7 shrink-0 text-[22px] font-extrabold tabular-nums text-muted-foreground/60">{i + 1}</span>
            <span>
              <span className="block text-[18px] font-bold leading-snug text-foreground">{tr(r.text)}</span>
              {r.note && <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">{tr(r.note)}</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[20px] font-extrabold leading-snug text-foreground">{tr("Use the platform because you have understood it well.")}</p>
      <p className="mt-9 text-[20px] font-extrabold leading-snug text-foreground">{tr("Be sure to follow our official channels.")}</p>
      <ul className="mt-2">
        {CHANNELS.map((c) => (
          <li key={c.href} className="border-t border-border first:border-t-0">
            <a href={c.href} target="_blank" rel="noopener noreferrer" className="flex items-baseline justify-between gap-3 py-3 hover:opacity-70">
              <span className="text-[15px] text-muted-foreground">{tr(c.name)}</span>
              <span className="text-[16px] font-bold text-foreground">{c.handle}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{tr("These are the only ones. Any other account in our name is not us.")}</p>
    </section>
  );
}
