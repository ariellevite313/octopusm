"use client";
/** omdot.fun/aido : page ouverte depuis Aido (Réglages, OMdotfun) pour relier les deux comptes. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Mirage } from "@/components/shared/mirage";
import { AidoConnect, AidoDone, type AidoLink } from "@/components/profile/aido-connect";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";

export function AidoPage() {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [link, setLink] = useState<AidoLink | null | undefined>(undefined);
  useEffect(() => {
    if (!isAuthenticated) return;
    let on = true;
    fetch("/api/aido-link", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { link: null })).then((j) => { if (on) setLink(j.link ?? null); }).catch(() => { if (on) setLink(null); });
    return () => { on = false; };
  }, [isAuthenticated, walletAddress]);
  return (
    <main className="mx-auto max-w-md px-4 pb-24 pt-8">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/aido-logo.png" alt="Aido" className="size-12 invert dark:invert-0" />
      <h1 className="mt-4 text-[26px] font-bold tracking-tight text-foreground">{tr("Link Aido and OMdotfun")}</h1>
      <p className="mb-6 mt-2 text-[15px] text-muted-foreground">{tr("Your Aido profile appears on your OMdotfun profile, and Aido finds the creator fees of your tokens by itself.")}</p>
      {!isAuthenticated
        ? <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-12 w-full rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Connect to OMdotfun")}</button>
        : link === undefined ? <div className="flex h-40 items-center justify-center"><Mirage className="size-6" /></div>
          : link ? <div className="space-y-4"><AidoDone link={link} /><Link href={`/profile/${walletAddress}`} className="inline-block text-[14px] font-bold text-foreground underline">{tr("See my profile")}</Link></div>
            : <AidoConnect onLinked={setLink} />}
    </main>
  );
}
