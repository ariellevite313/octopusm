"use client";

/**
 * Ligne « Ambassadeur chez OMdotfun » sur le profil, comme les affiliations de X : logo, titre, flèche pour déplier,
 * puis la fiche : rôle, programme officiel, depuis quand (durée), personnes parrainées et communauté.
 * Seuls les ambassadeurs validés par l'admin l'ont.
 */
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Info } from "lucide-react";
import { useT } from "@/lib/i18n";

type AmbInfo = { since: string | null; referred: number; community: { slug: string; name: string; members: number } | null };

function duration(since: string, tr: (s: string, v?: Record<string, string | number>) => string) {
  const d = new Date(since), now = new Date();
  const months = Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
  const y = Math.floor(months / 12), m = months % 12;
  if (!months) return tr("less than a month");
  return [y ? tr(y > 1 ? "{n} years" : "{n} year", { n: y }) : null, m ? tr(m > 1 ? "{n} months" : "{n} month", { n: m }) : null].filter(Boolean).join(" ");
}

export function AmbassadorLine({ info }: { info: AmbInfo }) {
  const { tr, lang } = useT();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState(false);
  const since = info.since ? new Date(info.since).toLocaleDateString(lang || undefined, { month: "short", year: "numeric" }) : null;
  // Le logo OMdotfun (le chat), à sa vraie forme et à taille fixe : rien d'autre ne peut l'agrandir
  const logo = (px: number) => (
    <span role="img" aria-label="OMdotfun" className="inline-block shrink-0 bg-contain bg-center bg-no-repeat" style={{ width: px, height: px, minWidth: px, backgroundImage: "url(/omdot-icon.png)" }} />
  );
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 text-[15px] text-muted-foreground">
        <button onClick={() => setOpen((v) => !v)} className="flex min-w-0 items-center gap-2" aria-expanded={open}>
          {logo(20)}
          <span className="truncate">{tr("Ambassador at OMdotfun")}</span>
          <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button onClick={() => setWhy((v) => !v)} aria-label={tr("What is an ambassador?")} className="flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-muted"><Info className="size-[18px]" /></button>
      </div>
      {why && <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground">{tr("Ambassadors are chosen by the OMdotfun team. They bring new people to the platform and earn 20% of the platform fee on their referrals.")} <Link href="/ambassadors" className="font-semibold text-foreground underline">{tr("Learn more")}</Link></p>}
      {open && (
        <div className="mt-3 flex gap-3">
          {logo(40)}
          <div className="min-w-0 text-[15px] leading-snug">
            <p className="font-bold text-foreground">{tr("Ambassador")}</p>
            <p className="text-muted-foreground">OMdotfun · {tr("Official program")}</p>
            {since && info.since && <p className="text-muted-foreground">{since} - {tr("Today")} · {duration(info.since, tr)}</p>}
            <p className="mt-1 text-muted-foreground"><span className="num font-semibold text-foreground">{info.referred.toLocaleString()}</span> {tr("people referred")}</p>
            {info.community && <Link href={`/c/${info.community.slug}`} className="mt-0.5 block truncate text-muted-foreground hover:underline">{tr("Community")}: <span className="font-semibold text-foreground">{info.community.name}</span> · {info.community.members.toLocaleString()} {tr("members")}</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
