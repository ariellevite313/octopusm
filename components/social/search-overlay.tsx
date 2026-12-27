"use client";

import { thumb } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, X, Clock, Hash } from "lucide-react";
import { useT } from "@/lib/i18n";
import { OctoBadge } from "@/components/leaderboard/octo-tier-badge";
import { shortAddress } from "@/lib/format";
import { TokenSearchPanel, type SearchToken } from "@/components/social/token-search-panel";

type Token = SearchToken;
type Post = { id: string; body: string; image: string | null; created_at: string; author: string; author_name: string | null; author_avatar: string | null; author_octo: number };
type Account = { wallet: string; username: string | null; name: string | null; avatar: string | null; octo: number };
type Res = { tokens: Token[]; posts: Post[]; accounts: Account[] };
type Tab = "all" | "tokens" | "posts" | "accounts";

const KEY = "om_recent_search";
const readRecent = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]").slice(0, 6); } catch { return []; } };
const writeRecent = (l: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, 6))); } catch { /* stockage indisponible */ } };
const saveRecent = (q: string) => { try { localStorage.setItem(KEY, JSON.stringify([q, ...readRecent().filter((x) => x !== q)].slice(0, 6))); } catch { /* stockage indisponible */ } };

const usd = (n: number | null) => n == null ? "" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
const price = (n: number | null) => n == null ? "" : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(3)}`;
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

/** Mot cherché surligné dans un extrait */
function Hl({ text, q }: { text: string; q: string }) {
  const k = q.replace(/^[#$@]/, "").trim();
  if (!k) return <>{text}</>;
  const i = text.toLowerCase().indexOf(k.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <span>{text.slice(0, i)}<mark className="rounded-sm bg-primary/20 text-foreground">{text.slice(i, i + k.length)}</mark>{text.slice(i + k.length)}</span>;
}

/** Loupe en verre transparent : ouvre la recherche (tokens, posts, comptes). */
export function SearchButton({ className = "" }: { className?: string }) {
  const { tr } = useT();
  return (
    <button
      type="button"
      aria-label={tr("Search")}
      title={tr("Search")}
      onClick={() => window.dispatchEvent(new CustomEvent("open-search"))}
      className={`flex size-9 shrink-0 items-center justify-center text-foreground transition-transform active:scale-95 ${className}`}
    >
      <Search className="size-[19px]" strokeWidth={2.2} />
    </button>
  );
}

const CHAIN_NAME: Record<string, string> = { solana: "Solana", arc: "Arc", base: "Base", bnb: "BNB", hyperliquid: "HyperEVM", ethereum: "Ethereum", arbitrum: "Arbitrum", polygon: "Polygon", avalanche: "Avalanche", ink: "Ink" };

export function SearchOverlay() {
  const { tr } = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [res, setRes] = useState<Res | null>(null);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  // Token ouvert dans la recherche (fiche avec graphique, Acheter / Vendre)
  const [picked, setPicked] = useState<Token | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent<string | undefined>).detail; setQ(typeof d === "string" ? d : ""); setOpen(true); setRecent(readRecent()); };
    window.addEventListener("open-search", h);
    return () => window.removeEventListener("open-search", h);
  }, []);
  useEffect(() => { setOpen(false); setPicked(null); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    setTimeout(() => input.current?.focus(), 30);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);

  useEffect(() => {
    const s = q.trim();
    if (!s || s.replace(/^[#$@]/, "").length < 1) { setRes(null); return; }
    setLoading(true);
    let off = false;
    const id = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(s)}&type=${tab}`).then((r) => r.json()).then((j) => {
        if (off) return;
        setRes({ tokens: j.tokens ?? [], posts: j.posts ?? [], accounts: j.accounts ?? [] }); setLoading(false);
        // Adresse collée d'un token : sa fiche s'ouvre tout de suite
        const isAddr = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) || /^0x[0-9a-fA-F]{40}$/.test(s);
        const hit = isAddr ? ((j.tokens ?? []) as Token[]).find((x) => (x.mint ?? "").toLowerCase() === s.toLowerCase()) : null;
        if (hit) setPicked(hit);
      })
        .catch(() => { if (!off) { setRes({ tokens: [], posts: [], accounts: [] }); setLoading(false); } });
    }, 250);
    return () => { off = true; clearTimeout(id); };
  }, [q, tab]);

  if (!open) return null;
  const done = () => { if (q.trim()) saveRecent(q.trim()); setOpen(false); };
  const empty = res && res.tokens.length + res.posts.length + res.accounts.length === 0;
  const TABS: [Tab, string][] = [["all", tr("All")], ["tokens", tr("Tokens")], ["posts", tr("Posts")], ["accounts", tr("Accounts")]];
  const show = (t: Tab) => tab === "all" || tab === t;

  return createPortal(
    <div className="fixed inset-0 z-[95] flex justify-center bg-background md:bg-black/40 md:backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="relative flex h-full w-full flex-col bg-background md:mt-[8vh] md:h-[80vh] md:max-w-xl md:overflow-hidden md:rounded-3xl md:border md:border-border md:shadow-2xl">
        {picked ? <TokenSearchPanel token={picked} onBack={() => setPicked(null)} onDone={done} /> : <>
        <div className="flex items-center gap-2 px-3 pt-3" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
          <label className="glass-btn flex h-12 flex-1 items-center gap-3 rounded-full px-4">
            <Search className="size-[18px] shrink-0 text-muted-foreground" />
            <input
              ref={input}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) saveRecent(q.trim()); }}
              placeholder={tr("Search tokens, posts, people")}
              className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              enterKeyHint="search"
            />
            {q && <button type="button" onClick={() => setQ("")} aria-label={tr("Clear")} className="text-muted-foreground"><X className="size-4" /></button>}
          </label>
          <button type="button" onClick={() => setOpen(false)} className="px-2 text-[15px] font-semibold text-foreground">{tr("Cancel")}</button>
        </div>

        <div className="mt-2 flex border-b border-border">
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex-1 py-3 text-[15px] font-bold ${tab === k ? "text-foreground shadow-[inset_0_-2px_0_currentColor]" : "text-muted-foreground"}`}>{label}</button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto pb-10">
          {!q.trim() ? (
            recent.length > 0 && (
              <div className="px-4 py-3">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr("Recent")}</p>
                  <button onClick={() => { writeRecent([]); setRecent([]); }} className="text-xs font-semibold text-muted-foreground hover:text-foreground">{tr("Clear all")}</button>
                </div>
                {recent.map((r) => (
                  <div key={r} className="flex w-full items-center gap-3 py-1 text-[15px]">
                    <button onClick={() => setQ(r)} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left"><Clock className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{r}</span></button>
                    <button onClick={() => { const l = recent.filter((x) => x !== r); writeRecent(l); setRecent(l); }} aria-label={tr("Remove")} className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
                  </div>
                ))}
              </div>
            )
          ) : loading && !res ? (
            <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-muted/60" />)}</div>
          ) : empty ? (
            <p className="px-6 py-16 text-center text-sm text-muted-foreground">{tr("No results.")}</p>
          ) : res && (
            <>
              {show("tokens") && res.tokens.length > 0 && (
                <section>
                  {tab === "all" && <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr("Tokens")}</p>}
                  {res.tokens.map((t) => (
                    <button key={t.id} type="button" onClick={() => (t.mint ? setPicked(t) : (window.location.href = t.href))} className="flex w-full items-center gap-3 border-b border-border px-4 py-2.5 text-left hover:bg-muted/50">
                      <span className="relative shrink-0">
                        {t.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={t.logo} alt="" className="size-10 rounded-full bg-muted object-cover" />
                        ) : <span className="flex size-10 items-center justify-center rounded-full bg-muted text-xs font-bold">{(t.ticker || "?").slice(0, 3)}</span>}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/chains/${t.chain}.png`} alt="" className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full border-2 border-background bg-background object-contain" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-[15px] font-bold"><Hl text={t.name} q={q} /></span>
                          <span className="num shrink-0 text-[14px] font-semibold">{price(t.price_usd)}</span>
                        </span>
                        <span className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground">{t.ticker.toUpperCase()} · {CHAIN_NAME[t.chain] ?? t.chain} · {usd(t.market_cap_usd)}</span>
                          {t.change24h != null && <span className={`num shrink-0 text-[12.5px] ${t.change24h >= 0 ? "text-up" : "text-down"}`}>{t.change24h >= 0 ? "+" : ""}{t.change24h.toFixed(2)}%</span>}
                        </span>
                      </span>
                    </button>
                  ))}
                </section>
              )}
              {show("posts") && res.posts.length > 0 && (
                <section>
                  {tab === "all" && <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr("Posts")}</p>}
                  {res.posts.map((p) => {
                    const name = p.author_name ?? shortAddress(p.author);
                    return (
                      <Link key={p.id} href={`/post/${p.id}`} onClick={done} className="flex gap-3 border-b border-border px-4 py-3 hover:bg-muted/50">
                        {p.author_avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb(p.author_avatar, 36)} alt="" className="size-9 shrink-0 rounded-full object-cover" />
                        ) : <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{name[0]?.toUpperCase()}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm font-bold">{name}<OctoBadge totalOcto={p.author_octo} size={14} /><span className="font-normal text-muted-foreground">· {ago(p.created_at)}</span></span>
                          <span className="line-clamp-3 text-[14px] leading-snug"><Hl text={p.body} q={q} /></span>
                        </span>
                        {p.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
                        )}
                      </Link>
                    );
                  })}
                </section>
              )}
              {show("accounts") && res.accounts.length > 0 && (
                <section>
                  {tab === "all" && <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">{tr("Accounts")}</p>}
                  {res.accounts.map((u) => {
                    const name = u.name ?? shortAddress(u.wallet);
                    return (
                      <Link key={u.wallet} href={`/profile/${u.wallet}`} onClick={done} className="flex items-center gap-3 border-b border-border px-4 py-3 hover:bg-muted/50">
                        {u.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb(u.avatar, 40)} alt="" className="size-10 rounded-full object-cover" />
                        ) : <span className="flex size-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{name[0]?.toUpperCase()}</span>}
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-bold"><Hl text={name} q={q} /><OctoBadge totalOcto={u.octo} size={15} /></span>
                          <span className="block text-sm text-muted-foreground">{u.username ? `@${u.username}` : shortAddress(u.wallet)}</span>
                        </span>
                      </Link>
                    );
                  })}
                </section>
              )}
              {q.trim().startsWith("#") && (
                <Link href={`/?tag=${encodeURIComponent(q.trim().slice(1).toLowerCase())}`} onClick={done} className="flex items-center gap-3 px-4 py-4 text-[15px] font-semibold text-primary"><Hash className="size-4" />{tr("See all posts with")} {q.trim()}</Link>
              )}
            </>
          )}
        </div>
        </>}
      </div>
    </div>,
    document.body,
  );
}
