"use client";

/** Texte avec les liens cliquables (soulignés) : http(s)://… et les domaines nus (omdot.fun, x.com/…). Le reste tel quel. */
import { full, LINK_RE } from "@/lib/links";
export { firstLink, LINK_RE } from "@/lib/links";

export function Linkified({ text, linkClass = "text-[#34a4f1]" }: { text: string; linkClass?: string }) {
  const parts = text.split(LINK_RE);
  return (
    <>
      {parts.map((p, i) => i % 2 === 1
        ? <a key={i} href={full(p)} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className={`underline underline-offset-2 [overflow-wrap:anywhere] ${linkClass}`}>{p}</a>
        : <span key={i}>{p}</span>)}
    </>
  );
}
