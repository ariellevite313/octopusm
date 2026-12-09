"use client";

/** Le mème $WARREN : la vidéo, ses sous-titres dans la langue choisie, et le texte complet en dessous. */
import { useEffect, useRef, useState } from "react";
import { useT, type Lang } from "@/lib/i18n";
import { WARREN_MEME_LINES } from "@/lib/warren-meme";

const LANGS: [Lang, string][] = [["en", "EN"], ["fr", "FR"], ["es", "ES"], ["pt", "PT"], ["ru", "RU"], ["tr", "TR"], ["zh", "中文"], ["ar", "AR"]];

export function WarrenMeme() {
  const { tr, lang: siteLang } = useT();
  const [lang, setLang] = useState<Lang>(siteLang);
  const [t, setT] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => setLang(siteLang), [siteLang]);

  const cur = WARREN_MEME_LINES.find((l) => t >= l.s && t < l.e);
  const seek = (s: number) => { const v = video.current; if (!v) return; v.currentTime = s; void v.play().catch(() => {}); };

  return (
    <section className="mt-10">
      <div className="flex items-center gap-2">
        <h2 className="text-[20px] font-extrabold tracking-tight">{tr("The $WARREN meme")}</h2>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-bold uppercase tracking-wide text-muted-foreground">{tr("Meme")}</span>
      </div>
      <div className="relative mt-3 overflow-hidden rounded-[22px] bg-black">
        <video ref={video} src="/warren/meme.mp4" poster="/warren/meme.jpg" controls playsInline preload="metadata"
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} className="block aspect-[540/548] w-full" />
        {cur && (
          <p dir={lang === "ar" ? "rtl" : undefined} className="pointer-events-none absolute inset-x-3 bottom-14 mx-auto w-fit max-w-[92%] rounded-xl bg-black/75 px-3 py-1.5 text-center text-[15px] font-semibold leading-snug text-white">
            {cur.t[lang]}
          </p>
        )}
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto scrollbar-none">
        {LANGS.map(([l, label]) => (
          <button key={l} onClick={() => setLang(l)} className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-bold ${lang === l ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{label}</button>
        ))}
      </div>
      {/* Texte complet : toucher une phrase lance la vidéo à ce moment */}
      <ol dir={lang === "ar" ? "rtl" : undefined} className="mt-4 space-y-1">
        {WARREN_MEME_LINES.map((l) => {
          const on = cur === l;
          return (
            <li key={l.s}>
              <button onClick={() => seek(l.s)} className={`flex w-full gap-3 rounded-xl px-2 py-2 text-left transition-colors ${on ? "bg-muted" : "hover:bg-muted/60"}`}>
                <span className="num w-10 shrink-0 pt-0.5 text-[12px] font-semibold text-muted-foreground">{`${Math.floor(l.s / 60)}:${String(Math.floor(l.s % 60)).padStart(2, "0")}`}</span>
                <span className={`text-[15px] leading-snug ${on ? "font-semibold text-foreground" : "text-foreground/85"}`}>{l.t[lang]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[12px] text-muted-foreground">{tr("Interview clip: CNBC.")}</p>
    </section>
  );
}
