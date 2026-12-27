"use client";

import { thumb } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import { AtSign, BarChart3, Check, ChevronDown, Globe, Hash, ImagePlus, SlidersHorizontal, X } from "lucide-react";
import { useImageEditor } from "@/components/shared/image-editor";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { getWalletProfile } from "@/services/wallet-service";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import type { FeedPost, QuotedPost } from "@/lib/social/posts";
import { QuotedCard } from "./quoted-card";
import { MarketCard } from "./market-card";
import type { SharedMarket } from "@/lib/social/posts";
import { extractMarketRef } from "@/lib/social/rich";
import { MAX_BODY, MAX_IMAGES, MAX_IMAGE_BYTES, IMAGE_TYPES } from "@/lib/social/posts";
import { shrinkImage } from "@/lib/shrink-image";
import { Mirage } from "@/components/shared/mirage";
import { GifIcon, GifSheet, type Gif } from "./thread-replies";

type Comm = { slug: string; name: string; logo_src?: string | null; member_count?: number };
type Suggest = { wallet: string; username: string; name: string | null; avatar: string | null };
/** Token proposé quand on tape $mot : on choisit le vrai (logo, réseau, capitalisation) */
type TokenSug = { mint: string; symbol: string; name: string; logo: string | null; mcap: number | null; price?: number | null; change24h: number | null; chain: string; verified?: boolean };
const price = (n: number | null | undefined) => (n == null ? "" : n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${n.toPrecision(3)}`);
const usd = (n: number | null) => (n == null ? "" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
/** Lien du token choisi, ajouté à la fin du post : il affiche la carte du bon token (adresse exacte), jamais un homonyme */
const tokenLink = (t: { mint: string; chain: string }) => `https://omdot.fun/share/token/${t.mint}?chain=${t.chain}`;

export function ComposeModal({ onClose, onPosted, initialBody = "", quote = null, community = null }: { onClose: () => void; onPosted: (p: FeedPost) => void; initialBody?: string; quote?: QuotedPost | null; community?: Comm | null }) {
  const { tr } = useT();
  // Où publier : mon profil ou une de mes communautés
  const [target, setTarget] = useState<string>(community?.slug ?? "");
  const [mine, setMine] = useState<Comm[]>(community ? [community] : []);
  useEffect(() => {
    if (quote || community) return;
    fetch("/api/communities?mine=1").then((r) => (r.ok ? r.json() : null)).then((j) => setMine(((j?.communities ?? []) as Comm[]).map((c) => ({ slug: c.slug, name: c.name, logo_src: c.logo_src ?? null, member_count: c.member_count ?? 0 })))).catch(() => {});
  }, [quote, community]);
  const [audOpen, setAudOpen] = useState(false);
  const { walletAddress } = useAuth();
  const { data: me } = useQuery({ queryKey: ["wallet-profile", walletAddress], queryFn: () => getWalletProfile(walletAddress ?? ""), staleTime: 60_000, enabled: !!walletAddress });
  // Téléphone : la fenêtre suit la zone visible, la barre d'outils reste juste au-dessus du clavier
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const on = () => setVv({ h: v.height, top: v.offsetTop });
    on();
    v.addEventListener("resize", on); v.addEventListener("scroll", on);
    return () => { v.removeEventListener("resize", on); v.removeEventListener("scroll", on); };
  }, []);
  // Le champ grandit avec le texte
  useEffect(() => {
    const el = area.current; if (!el) return;
    el.style.height = "auto"; el.style.height = `${Math.max(quote ? 72 : 120, el.scrollHeight)}px`;
  });
  // Insère $, @ ou # à l'endroit du curseur (les suggestions @ s'ouvrent ensuite)
  function insert(ch: string) {
    const el = area.current;
    const pos = el?.selectionStart ?? body.length;
    const pre = body.slice(0, pos), sep = pre && !/\s$/.test(pre) ? " " : "";
    const next = (pre + sep + ch + body.slice(pos)).slice(0, MAX_BODY);
    setBody(next);
    // Bouton $ : la liste des cryptos s'ouvre tout de suite
    if (ch === "$") searchTokens("");
    const at = pre.length + sep.length + ch.length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at, at); });
  }
  const [body, setBody] = useState(initialBody);
  const [sug, setSug] = useState<Suggest[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);

  // $mot : les cryptos qui correspondent, avec leur capitalisation, pour choisir la bonne
  const [tokSug, setTokSug] = useState<TokenSug[]>([]);
  const [tagSug, setTagSug] = useState<{ tag: string; n: number }[]>([]);
  function pickTag(t: string) {
    const el = area.current;
    const pos = el?.selectionStart ?? body.length;
    const before = body.slice(0, pos).replace(/#([\p{L}\p{N}_]{0,30})$/u, `#${t} `);
    setBody((before + body.slice(pos)).slice(0, MAX_BODY));
    setTagSug([]);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(before.length, before.length); });
  }
  const [picked, setPicked] = useState<TokenSug | null>(null);
  const tokSeq = useRef(0);
  function searchTokens(q: string) {
    const seq = ++tokSeq.current;
    const url = q.length >= 2 ? `/api/terminal?q=${encodeURIComponent(q)}` : "/api/terminal?list=trending";
    fetch(url).then((r) => r.json()).then((j) => {
      if (seq !== tokSeq.current) return;
      const all = ((j.tokens ?? []) as TokenSug[]).filter((t) => t.mint && t.symbol && !(t as { soon?: boolean }).soon);
      const qq = q.toLowerCase();
      // Le symbole exact d'abord, puis par capitalisation
      const list = all.filter((t) => t.symbol.toLowerCase().startsWith(qq) || t.name.toLowerCase().includes(qq))
        .sort((a, b) => Number(b.symbol.toLowerCase() === qq) - Number(a.symbol.toLowerCase() === qq) || (b.mcap ?? 0) - (a.mcap ?? 0)).slice(0, 8);
      setTokSug(list);
    }).catch(() => { if (seq === tokSeq.current) setTokSug([]); });
  }
  function pickToken(t: TokenSug) {
    const el = area.current;
    const pos = el?.selectionStart ?? body.length;
    const before = body.slice(0, pos).replace(/\$([A-Za-z0-9]{0,16})$/, `$${t.symbol.toUpperCase()} `);
    setBody((before + body.slice(pos)).slice(0, MAX_BODY));
    setPicked(t);
    setTokSug([]);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(before.length, before.length); });
  }

  // Suggestions @ : mot en cours de frappe qui commence par @
  function onType(v: string) {
    setBody(v.slice(0, MAX_BODY));
    const pos = area.current?.selectionStart ?? v.length;
    const cash = v.slice(0, pos).match(/(?:^|\s)\$([A-Za-z][A-Za-z0-9]{0,15})?$/);
    if (cash) { setSug([]); searchTokens(cash[1] ?? ""); return; }
    tokSeq.current++; setTokSug([]);
    // #mot : les hashtags du moment
    const tag = v.slice(0, pos).match(/(?:^|\s)#([\p{L}\p{N}_]{0,30})$/u);
    if (tag) { setSug([]); fetch(`/api/tags?q=${encodeURIComponent(tag[1])}`).then((r) => r.json()).then((j) => setTagSug(j.tags ?? [])).catch(() => setTagSug([])); return; }
    setTagSug([]);
    const m = v.slice(0, pos).match(/(?:^|\s)@([A-Za-z0-9_]{1,30})$/);
    if (!m) { setSug([]); return; }
    fetch(`/api/users/search?q=${encodeURIComponent(m[1])}`).then((r) => r.json()).then((j) => setSug(j.users ?? [])).catch(() => setSug([]));
  }
  function pickUser(u: Suggest) {
    const el = area.current;
    const pos = el?.selectionStart ?? body.length;
    const before = body.slice(0, pos).replace(/@([A-Za-z0-9_]{0,30})$/, `@${u.username} `);
    const next = (before + body.slice(pos)).slice(0, MAX_BODY);
    setBody(next);
    setSug([]);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(before.length, before.length); });
  }
  // Lien de marché collé : la carte (titre, options) apparaît tout de suite, avant de publier
  const [market, setMarket] = useState<SharedMarket | null>(null);
  const refKey = (() => { const r = extractMarketRef(body); return r ? `${r.kind}:${r.key}` : ""; })();
  useEffect(() => {
    if (!refKey) { setMarket(null); return; }
    let off = false;
    const t = setTimeout(() => {
      fetch(`/api/markets/preview?text=${encodeURIComponent(body)}`).then((r) => r.json()).then((j) => { if (!off) setMarket(j.market ?? null); }).catch(() => { if (!off) setMarket(null); });
    }, 350);
    return () => { off = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey]);
  const [files, setFiles] = useState<File[]>([]);
  const editor = useImageEditor();
  // Retouche d'une image déjà ajoutée (recadrer, filtres, texte)
  const editAt = async (i: number) => { const f = files[i]; if (!f) return; const out = await editor.edit(f); if (out) setFiles((l) => l.map((x, j) => (j === i ? out : x))); };
  const [previews, setPreviews] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // GIF choisi dans GIPHY (bouton visible seulement si le serveur a une clé GIPHY)
  const [gif, setGif] = useState<Gif | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifsOn, setGifsOn] = useState(false);
  useEffect(() => { fetch("/api/gifs?q=").then((r) => r.json()).then((j) => setGifsOn(!!j.enabled)).catch(() => {}); }, []);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (fileRef.current) fileRef.current.value = "";
    const next = [...files];
    let over = false;
    for (const raw of picked) {
      if (!IMAGE_TYPES.includes(raw.type)) { toast.error(tr("Images only (JPG, PNG, WEBP, GIF). No video.")); continue; }
      if (next.length + (gif ? 1 : 0) >= MAX_IMAGES) { over = true; break; }
      // Photo réduite dans le navigateur avant l'envoi
      const f = await shrinkImage(raw);
      if (f.size > MAX_IMAGE_BYTES) { toast.error(tr("Image too large (max 5 MB)")); continue; }
      next.push(f);
    }
    if (over) toast.error(tr("Up to {n} images per post", { n: MAX_IMAGES }));
    setFiles(next);
  }

  async function submit() {
    setSending(true);
    const fd = new FormData();
    // Token choisi dans la liste : son lien exact est ajouté (la carte du bon token s'affiche dans le post)
    const withToken = picked && new RegExp(`\\$${picked.symbol.replace(/[^A-Za-z0-9]/g, "")}\\b`, "i").test(body) && !body.includes("omdot.fun/share/token/")
      ? `${body.trim()}\n${tokenLink(picked)}`.slice(0, MAX_BODY) : body.trim();
    fd.append("body", withToken);
    files.forEach((f) => fd.append("images", f));
    if (gif) fd.append("gif", gif.url);
    if (quote) fd.append("quote_of", quote.id);
    if (target && !quote) fd.append("community", target);
    const r = await fetch("/api/posts", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setSending(false);
    if (!r.ok) { toast.error(tr(j.error ?? "Something went wrong")); return; }
    onPosted(j.post as FeedPost);
    onClose();
  }

  const canPost = (body.trim().length > 0 || files.length > 0 || !!gif) && !sending;

  const current = mine.find((c) => c.slug === target) ?? null;
  const left = MAX_BODY - body.length;
  const R = 9, C = 2 * Math.PI * R;
  const toolBtn = "flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted disabled:opacity-35";

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 sm:flex sm:items-start sm:justify-center sm:pt-[6vh]" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true"
        style={vv ? { "--vvh": `${vv.h}px`, "--vvt": `${vv.top}px` } as React.CSSProperties : undefined}
        className="fixed inset-x-0 top-[var(--vvt,0px)] flex h-[var(--vvh,100dvh)] flex-col bg-background sm:static sm:h-auto sm:max-h-[86vh] sm:w-full sm:max-w-[600px] sm:rounded-[24px] sm:border sm:border-border">
        {/* Haut : fermer, publier */}
        <div className="flex shrink-0 items-center justify-between px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))]">
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-10 items-center justify-center rounded-full hover:bg-muted"><X className="size-6" /></button>
          <button onClick={submit} disabled={!canPost} className="flex h-9 items-center gap-2 rounded-full bg-foreground px-5 text-[15px] font-bold text-background disabled:opacity-40">
            {sending && <Mirage className="size-4" />}{quote ? tr("Quote") : tr("Post")}
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <div className="flex gap-3">
            {me?.avatar_src
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={thumb(me.avatar_src, 40)} alt="" className="size-10 shrink-0 rounded-full object-cover" />
              : <span className="size-10 shrink-0 rounded-full bg-muted" />}
            <div className="min-w-0 flex-1">
              {!quote && (
                <button type="button" onClick={() => !community && setAudOpen(true)} disabled={!!community}
                  className="mb-2 inline-flex h-7 items-center gap-1 rounded-full border border-foreground/40 px-3 text-[13px] font-bold text-foreground disabled:opacity-100">
                  {current ? current.name : tr("Everyone")}{!community && <ChevronDown className="size-3.5" />}
                </button>
              )}
              <div className="relative">
                <textarea
                  ref={area}
                  value={body}
                  onChange={(e) => onType(e.target.value)}
                  autoFocus
                  placeholder={quote ? tr("Add a comment") : tr("What's happening?")}
                  className="block w-full resize-none bg-transparent pt-1 text-[18px] leading-snug text-foreground outline-none placeholder:text-muted-foreground"
                />
                {tagSug.length > 0 && (
                  <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
                    {tagSug.map((t) => (
                      <li key={t.tag}>
                        <button type="button" onClick={() => pickTag(t.tag)} className="block w-full px-3 py-2 text-left hover:bg-muted">
                          <span className="block text-[15px] font-bold text-foreground">#{t.tag}</span>
                          <span className="block text-[12px] text-muted-foreground">{tr("Trending")} · {t.n.toLocaleString()} {tr(t.n > 1 ? "posts" : "post")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {tokSug.length > 0 && (
                  <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-[320px] overflow-y-auto rounded-2xl border border-border bg-card shadow-xl">
                    <li className="px-3 pb-1 pt-2 text-[12px] font-semibold text-muted-foreground">{tr("Choose the right token")}</li>
                    {tokSug.map((t) => (
                      <li key={`${t.chain}:${t.mint}`}>
                        <button type="button" onClick={() => pickToken(t)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted">
                          <span className="relative shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {t.logo ? <img src={t.logo} alt="" className="size-9 rounded-full bg-muted object-cover" /> : <span className="flex size-9 items-center justify-center rounded-full bg-muted text-[11px] font-bold">{t.symbol.slice(0, 3)}</span>}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/chains/${t.chain}.png`} alt={t.chain} className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full border-2 border-card bg-card object-contain" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-2">
                              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-foreground">{t.name}</span>
                              <span className="num shrink-0 text-[13px] font-semibold text-foreground">{price(t.price)}</span>
                            </span>
                            <span className="flex items-baseline gap-2">
                              <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">{t.symbol.toUpperCase()} · {t.chain.toUpperCase()} · {usd(t.mcap)} · {t.mint.slice(0, 6)}…</span>
                              {t.change24h != null && <span className={`num shrink-0 text-[12px] ${t.change24h >= 0 ? "text-up" : "text-down"}`}>{t.change24h >= 0 ? "+" : ""}{t.change24h.toFixed(2)}%</span>}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {sug.length > 0 && (
                  <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
                    {sug.map((u) => (
                      <li key={u.wallet}>
                        <button type="button" onClick={() => pickUser(u)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted">
                          {u.avatar ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb(u.avatar, 32)} alt="" className="size-8 rounded-full object-cover" />
                          ) : <span className="size-8 rounded-full bg-muted" />}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-foreground">{u.name ?? u.username}</span>
                            <span className="block text-xs text-muted-foreground">@{u.username}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {market && !quote && <div className="pointer-events-none"><MarketCard m={market} /></div>}
              {quote && <div className="mt-3"><QuotedCard q={quote} link={false} /></div>}
              {picked && (
                <div className="mt-3 flex w-fit max-w-full items-center gap-2.5 rounded-2xl border border-border bg-card py-2 pl-2.5 pr-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {picked.logo ? <img src={picked.logo} alt="" className="size-8 shrink-0 rounded-full bg-muted object-cover" /> : <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold">{picked.symbol.slice(0, 3)}</span>}
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-bold text-foreground">{picked.name}</span>
                    <span className="num block truncate text-[12px] text-muted-foreground">{picked.symbol.toUpperCase()} <b className="text-foreground">{price(picked.price)}</b> {picked.change24h != null && <span className={picked.change24h >= 0 ? "text-up" : "text-down"}>{picked.change24h >= 0 ? "+" : ""}{picked.change24h.toFixed(1)}%</span>} · {usd(picked.mcap)}</span>
                  </span>
                  <button type="button" onClick={() => setPicked(null)} aria-label={tr("Remove")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
                </div>
              )}
              {gif && (
                <div className="relative mt-3 w-fit overflow-hidden rounded-2xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={gif.url} alt="" className="max-h-60 w-auto" />
                  <button onClick={() => setGif(null)} aria-label={tr("Remove")} className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"><X className="size-4" /></button>
                </div>
              )}
              {previews.length > 0 && (
                <div className={previews.length > 1 ? "-mr-4 mt-3 flex snap-x snap-mandatory gap-2 overflow-x-auto pr-4 touch-pan-x overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "mt-3"} data-hscroll>
                  {previews.map((u, i) => (
                    <div key={u} className={`relative shrink-0 snap-start overflow-hidden rounded-2xl ${previews.length > 1 ? "" : "w-full"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt="" className={previews.length > 1 ? "h-56 w-auto max-w-[70vw] object-cover" : "max-h-80 w-full object-cover"} />
                      <button onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={tr("Remove")} className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"><X className="size-4" /></button>
                      {files[i]?.type !== "image/gif" && <button onClick={() => void editAt(i)} className="absolute bottom-2 left-2 flex h-8 items-center gap-1.5 rounded-full bg-black/60 px-3 text-[13px] font-bold text-white"><SlidersHorizontal className="size-3.5" />{tr("Edit")}</button>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bas : qui peut répondre, outils (au-dessus du clavier) */}
        <div className="shrink-0 border-t border-border pb-[max(6px,env(safe-area-inset-bottom))]">
          {!quote && (
            <p className="flex items-center gap-1.5 px-4 pt-2.5 text-[13px] font-semibold text-foreground">
              <Globe className="size-4" />{current ? tr("Posted in {name}", { name: current.name }) : tr("Everyone can reply")}
            </p>
          )}
          <div className="flex items-center gap-0.5 px-2 pt-1">
            <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(",")} multiple className="hidden" onChange={pick} />
            <button onClick={() => fileRef.current?.click()} disabled={files.length >= MAX_IMAGES} aria-label={tr("Add image")} className={toolBtn}><ImagePlus className="size-[21px]" /></button>
            {(
              <button onClick={() => setGifOpen(true)} disabled={!!gif || files.length >= MAX_IMAGES} aria-label="GIF" className={toolBtn}><GifIcon /></button>
            )}
            <button onClick={() => insert("$")} aria-label={tr("Token")} className={`${toolBtn} text-[19px] font-extrabold`}>$</button>
            <button onClick={() => insert("@")} aria-label={tr("Mention")} className={toolBtn}><AtSign className="size-[20px]" /></button>
            <button onClick={() => insert("#")} aria-label={tr("Hashtag")} className={toolBtn}><Hash className="size-[20px]" /></button>
            <a href="/markets" aria-label={tr("Share a market")} title={tr("Paste a market link to show its card")} className={toolBtn}><BarChart3 className="size-[20px]" /></a>
            {/* Caractères restants, en cercle comme sur X */}
            <span className="ml-auto flex items-center gap-2 pr-2">
              {body.length > 0 && (
                <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden className="-rotate-90">
                  <circle cx="13" cy="13" r={R} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="2.4" />
                  <circle cx="13" cy="13" r={R} fill="none" stroke={left < 0 ? "#f4212e" : left <= 20 ? "#f5a623" : "currentColor"} strokeWidth="2.4" strokeLinecap="round"
                    strokeDasharray={C} strokeDashoffset={C * Math.max(0, 1 - body.length / MAX_BODY)} />
                </svg>
              )}
              {left <= 20 && <span className={`num text-[12px] ${left < 0 ? "text-down" : "text-muted-foreground"}`}>{left}</span>}
            </span>
          </div>
        </div>
      </div>

      {/* Choix de l'audience : tout le monde ou une de mes communautés */}
      {audOpen && (
        <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/50 sm:items-center" onClick={(e) => { e.stopPropagation(); setAudOpen(false); }}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-background px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-2 sm:rounded-[28px] sm:border sm:border-border">
            <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-muted-foreground/30" />
            <h3 className="mb-4 text-[24px] font-extrabold leading-tight">{tr("Choose audience")}</h3>
            <button onClick={() => { setTarget(""); setAudOpen(false); }} className="flex w-full items-center gap-3 py-2.5 text-left">
              <span className="relative flex size-12 items-center justify-center rounded-full bg-foreground text-background"><Globe className="size-6" />
                {!target && <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-background bg-up text-white"><Check className="size-3" strokeWidth={3} /></span>}
              </span>
              <span className="text-[16px] font-semibold">{tr("Everyone")}</span>
            </button>
            {mine.length > 0 && <p className="mb-1 mt-4 text-[15px] font-bold">{tr("My communities")}</p>}
            {mine.map((c) => (
              <button key={c.slug} onClick={() => { setTarget(c.slug); setAudOpen(false); }} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="relative shrink-0">
                  {c.logo_src
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={thumb(c.logo_src, 48)} alt="" className="size-12 rounded-xl object-cover" />
                    : <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-[18px] font-bold">{c.name[0]?.toUpperCase()}</span>}
                  {target === c.slug && <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-background bg-up text-white"><Check className="size-3" strokeWidth={3} /></span>}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-semibold">{c.name}</span>
                  <span className="block text-[13px] text-muted-foreground">{tr("{n} members", { n: (c.member_count ?? 0).toLocaleString("en-US") })}</span>
                </span>
              </button>
            ))}
            {mine.length === 0 && <a href="/communities" className="mt-3 block text-[14px] font-semibold text-muted-foreground underline">{tr("Join a community to post there")}</a>}
          </div>
        </div>
      )}
      {editor.node}
      {gifOpen && <div onClick={(e) => e.stopPropagation()}><GifSheet giphy={gifsOn} onClose={() => setGifOpen(false)} onPick={(g) => { setGif(g); setFiles((l) => l.slice(0, MAX_IMAGES - 1)); setGifOpen(false); }} /></div>}
    </div>
  );
}
