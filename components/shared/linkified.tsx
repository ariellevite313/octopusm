"use client";

/** Texte avec les liens cliquables (soulignés) : http(s)://… et les domaines nus (omdot.fun, x.com/…). Le reste tel quel. */
import { full, LINK_RE } from "@/lib/links";
import { SafeLink } from "@/components/shared/safe-link";
export { firstLink, LINK_RE } from "@/lib/links";

export function Linkified({ text, linkClass = "text-[#34a4f1]" }: { text: string; linkClass?: string }) {
  const parts = text.split(LINK_RE);
  return (
    <>
      {parts.map((p, i) => i % 2 === 1
        ? <SafeLink key={i} href={full(p)} className={`underline underline-offset-2 [overflow-wrap:anywhere] ${linkClass}`}>{p}</SafeLink>
        : <span key={i}>{p}</span>)}
    </>
  );
}
