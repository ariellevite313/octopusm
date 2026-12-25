"use client";

import { useT, Rich } from "@/lib/i18n";

/** Petite note « lis notre politique », en minuscules, à poser au bas des écrans importants. */
export function PolicyNote({ className = "" }: { className?: string }) {
  const { tr } = useT();
  return (
    <p className={`text-[11px] leading-relaxed text-muted-foreground ${className}`}>
      <Rich linkClass="underline underline-offset-2 text-foreground">{tr("nb: please read [our policy](/policy) before using omdot.fun.")}</Rich>
    </p>
  );
}
