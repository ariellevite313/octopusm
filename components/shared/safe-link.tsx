"use client";

/**
 * Lien protégé par le vérificateur d'Omero.
 * - Site connu (omdot.fun, x.com, phantom.app…) : s'ouvre directement.
 * - Lien dangereux : en rouge, barré, non cliquable ; le toucher explique pourquoi Omero le bloque.
 * - Autre site : une feuille « Tu quittes OMdot » montre l'adresse et les signes suspects (vérifiés aussi par le serveur :
 *   liste des admins, liste de Google, vraie destination d'un lien raccourci), puis Ouvrir ou Annuler.
 */
import { useMemo, useState } from "react";
import { ExternalLink, ShieldAlert, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { checkLink, type LinkReason, type LinkVerdict } from "@/lib/link-safety";

const full = (u: string) => (/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`);

export function SafeLink({ href, children, className = "", blockedClassName = "" }: { href: string; children: React.ReactNode; className?: string; blockedClassName?: string }) {
  const quick = useMemo(() => checkLink(href), [href]);
  const [sheet, setSheet] = useState<LinkVerdict | "loading" | null>(null);

  if (quick.level === "block") return (
    <>
      <span
        role="button" tabIndex={0}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSheet(quick); }}
        className={`cursor-help rounded px-0.5 text-down line-through decoration-2 ${blockedClassName}`}
        title="Dangerous link"
      >
        <ShieldAlert className="mr-0.5 inline size-[1em] -translate-y-px" />{children}
      </span>
      {sheet && <LinkSheet url={href} v={sheet} onClose={() => setSheet(null)} />}
    </>
  );

  if (quick.level === "safe") return <a href={full(href)} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className={className}>{children}</a>;

  return (
    <>
      <a
        href={full(href)} target="_blank" rel="noopener noreferrer nofollow" className={className}
        onClick={async (e) => {
          e.preventDefault(); e.stopPropagation();
          setSheet("loading");
          const v = await fetch(`/api/link-check?url=${encodeURIComponent(href)}`).then((r) => r.json()).catch(() => null) as LinkVerdict | null;
          setSheet(v?.level ? v : quick);
        }}
      >{children}</a>
      {sheet && <LinkSheet url={href} v={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

export function useReason() {
  const { tr } = useT();
  return (r: LinkReason) => tr(r.t, r.v);
}

/** Feuille d'explication : bloqué (sans bouton Ouvrir) ou départ vers un autre site */
export function LinkSheet({ url, v, onClose }: { url: string; v: LinkVerdict | "loading"; onClose: () => void }) {
  const { tr } = useT();
  const { isAdmin } = useAuth();
  const reason = useReason();
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 sm:items-center" onClick={(e) => { stop(e); onClose(); }}>
      <div onClick={stop} className="w-full max-w-md whitespace-normal rounded-t-[24px] bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] text-left text-foreground sm:rounded-[24px]">
        <div className="flex items-start justify-between gap-3">
          {v === "loading" ? (
            <p className="flex items-center gap-2 text-[17px] font-bold"><Mirage className="size-4" />{tr("Omero is checking this link...")}</p>
          ) : v.level === "block" ? (
            <p className="flex items-center gap-2 text-[18px] font-bold text-down"><ShieldAlert className="size-6 shrink-0" />{tr("Omero blocked this link")}</p>
          ) : v.level === "warn" ? (
            <p className="flex items-center gap-2 text-[18px] font-bold text-[#f5a623]"><TriangleAlert className="size-6 shrink-0" />{tr("Be careful with this link")}</p>
          ) : (
            <p className="flex items-center gap-2 text-[18px] font-bold"><ShieldCheck className="size-6 shrink-0 text-up" />{tr("You are leaving OMdot")}</p>
          )}
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"><X className="size-5" /></button>
        </div>
        <p className="mt-2 break-all rounded-xl bg-muted px-3 py-2 font-mono text-[13px] text-muted-foreground">{url}</p>
        {v !== "loading" && v.reasons.length > 0 && (
          <>
            <p className="mt-3 text-[14px] font-semibold">{tr(v.level === "block" ? "Why Omero thinks this link is dangerous:" : "What Omero noticed:")}</p>
            <ul className="mt-1.5 space-y-1.5">
              {v.reasons.map((r, i) => <li key={i} className="flex gap-2 text-[14px] leading-snug text-muted-foreground"><span aria-hidden className={`mt-1.5 size-1.5 shrink-0 rounded-full ${v.level === "block" ? "bg-down" : "bg-[#f5a623]"}`} />{reason(r)}</li>)}
            </ul>
          </>
        )}
        <p className="mt-3 rounded-xl border border-border px-3 py-2 text-[13px] text-muted-foreground">{tr("Never give your recovery phrase or private key to any site. OMdot will never ask for it.")}</p>
        {/* Admins : bloquer ce site pour tout le monde */}
        {isAdmin && v !== "loading" && v.level !== "block" && v.level !== "safe" && (
          <button onClick={async () => {
            const r = await fetch("/api/admin/blocked-domains", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: v.host }) }).catch(() => null);
            if (r?.ok) { toast.success(tr("Site blocked for everyone")); onClose(); } else toast.error(tr("Something went wrong"));
          }} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-full border border-down/40 text-[14px] font-semibold text-down hover:bg-down/10"><ShieldAlert className="size-4" />{tr("Block this site (admin)")}</button>
        )}
        {v === "loading" || v.level === "block" ? (
          <button onClick={onClose} className="mt-4 h-12 w-full rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Close")}</button>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={onClose} className="h-12 rounded-full bg-muted text-[15px] font-semibold">{tr("Cancel")}</button>
            <a href={full(url)} target="_blank" rel="noopener noreferrer nofollow" onClick={onClose} className="flex h-12 items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Open")}<ExternalLink className="size-4" /></a>
          </div>
        )}
      </div>
    </div>
  );
}
