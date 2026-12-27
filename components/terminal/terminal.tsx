"use client";

/**
 * Terminal OM (Solana) : solde, meilleurs traders, Favoris / Tokens / Up/Down, filtres, liste ;
 * page d'un token avec graphique en ligne, Détenteurs / Fil / À propos et barre d'achat.
 * Frais OM 0,3 % (0 % sur les tokens OM), toujours signé par le portefeuille de l'utilisateur.
 */
import { thumb } from "@/lib/thumb";
import { useSwipe } from "@/lib/use-swipe";
import { HoldersBubbles } from "@/components/launchpad/holders-bubbles";
import { TokenHolders } from "@/components/launchpad/token-holders";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Maximize2, PanelLeftClose, PanelLeftOpen, Activity, AlertTriangle, ArrowDownUp, ArrowLeftRight, BadgeCheck, Bell, Crosshair, CandlestickChart, Check, ChevronLeft, ExternalLink, Rocket, Search, SlidersHorizontal, Share2, Star, Trophy, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { AURA_MINT } from "@/lib/aura";
import { useAuth } from "@/providers/auth-provider";
import { getWalletProfile } from "@/services/wallet-service";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/i18n";
import { EVM_CHAINS, isEvmChain } from "@/lib/swap/evm";
import type { FeedPost } from "@/lib/social/posts";
import { CHAINS, EXTRA_EXPLORERS, findLogo, GT_NET, logoFor, type TerminalChain, type TerminalToken } from "@/lib/terminal";
import { SOL_MINT } from "@/lib/swap/mints";
import { UpDownSection } from "@/components/updown/updown-cards";

const SOL_USDC_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2"; // Raydium SOL/USDC
import { mevOn, setMev, toRaw } from "@/lib/swap/amounts";
import { isRug } from "@/lib/terminal-rug";
import { LiveTrades } from "./live-trades";
import { TokenInsights } from "./token-insights";
import { SecurityCard } from "@/components/terminal/security-card";
import { DevAlert } from "@/components/terminal/dev-alert";
import { PulseView } from "./pulse";
import { Positions } from "./positions";
import { AlertSheet } from "./alert-sheet";
import type { LimitPreset } from "./limit-sheet";
import { ProChart } from "./pro-chart";
import { ChillBagsTab } from "./chill-bags-tab";
import { TopPublisher } from "@/components/admin/top-publisher";
import { TokenPredictions } from "./token-predictions";
import { AdvFiltersForm, useAdvFilters } from "./advanced-filters";
import { ShareSheet, TOKEN_PERKS } from "@/components/shared/share-sheet";
import { AthBar, useAth } from "@/components/terminal/mc-ath";
import { CopyGlyph, swingBell } from "@/components/motion/moments";
import { OrdersTab, TradersTab } from "@/components/terminal/token-tabs";
import { OmLaunches } from "@/components/terminal/om-launches";
import { TerminalLineChart, T_RANGES, type ChartMark, type ChartMode, type TRange } from "./line-chart";
import { Mirage } from "@/components/shared/mirage";
import { TradeFlash } from "@/components/shared/trade-flash";
import { TokenTable } from "./token-table";

// Modules d'achat et de publication (librairies blockchain) : chargés à part, le graphique et les prix s'affichent d'abord
const boxLoading = () => <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>;
const SwapBox = dynamic(() => import("@/components/swap/swap-box").then((m) => m.SwapBox), { ssr: false, loading: boxLoading });
const EvmSwapBox = dynamic(() => import("@/components/swap/evm-swap-box").then((m) => m.EvmSwapBox), { ssr: false, loading: boxLoading });
const ArcBox = dynamic(() => import("@/components/swap/arc-box").then((m) => m.ArcBox), { ssr: false, loading: boxLoading });
const LimitSheet = dynamic(() => import("./limit-sheet").then((m) => m.LimitSheet), { ssr: false, loading: boxLoading });
const PostCard = dynamic(() => import("@/components/social/post-card").then((m) => m.PostCard), { ssr: false });
const BoostTokenSheet = dynamic(() => import("@/components/social/boost-token-sheet").then((m) => m.BoostTokenSheet), { ssr: false });

// ── Formats ───────────────────────────────────────────────────────────────────
/** +31.39K% : grosses variations depuis le lancement */
const compactPct = (p: number) => (Math.abs(p) >= 1e6 ? `${(p / 1e6).toFixed(2)}M%` : Math.abs(p) >= 1e3 ? `${(p / 1e3).toFixed(2)}K%` : `${p.toFixed(2)}%`);
const compact = (n: number | null, d = 1) => n == null ? "-" : n >= 1e9 ? `$${(n / 1e9).toFixed(d)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(d)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(d)}K` : `$${n.toFixed(2)}`;
function price(n: number | null): string {
  if (n == null) return "-";
  if (n >= 1) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
  if (n >= 0.0001) return `$${n.toFixed(6).replace(/0+$/, "")}`;
  if (!(n > 0)) return "$0";
  // Très petit prix : zéros comptés en indice (0.0₅275), comme GMGN, au lieu de 2.75e-6
  const z = -Math.floor(Math.log10(n)) - 1;
  return `$0.0${String.fromCharCode(8320 + Math.min(z, 9))}${(n * 10 ** z).toFixed(4).slice(2, 5)}`;
}
const pct = (n: number) => `${Math.abs(n) >= 1000 ? Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 }) : Math.abs(n).toFixed(2)}%`;
const isMintLike = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

// ── Favoris (préférence de ce navigateur) ─────────────────────────────────────
const FAV_KEY = "om_terminal_favs";
type PairedStock = { mint: string; name: string; symbol: string; logo: string | null; issuer: string };
/** Action réelle avec laquelle le token est en paire (rien pour SOL ou USDC). */
function usePairedStock(quote: string | null | undefined, chain: string | null | undefined) {
  const [s, setS] = useState<PairedStock | null>(null);
  useEffect(() => {
    setS(null);
    if (!quote || (chain && chain !== "solana")) return;
    let off = false;
    fetch(`/api/terminal/paired?quote=${encodeURIComponent(quote)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off) setS(j?.stock ?? null); }).catch(() => {});
    return () => { off = true; };
  }, [quote, chain]);
  return s;
}
function StockLogo({ s, size = 20 }: { s: PairedStock; size?: number }) {
  return s.logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={s.logo} alt={s.name} title={s.name} className="shrink-0 rounded-[5px] object-cover" style={{ width: size, height: size }} />
    : <span title={s.name} className="flex shrink-0 items-center justify-center rounded-[5px] bg-[#1d4ed8] text-[9px] font-bold text-white" style={{ width: size, height: size }}>{s.symbol.slice(0, 2)}</span>;
}

/** Filtre de la barre du Terminal : texte simple, pastille grise quand il est choisi. */
const CHIP = (on: boolean) => `flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[15px] font-semibold transition-colors ${on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`;

function readFavs(): TerminalToken[] {
  try { const v = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"); return Array.isArray(v) ? v.slice(0, 100) : []; } catch { return []; }
}
function writeFavs(list: TerminalToken[]) { try { localStorage.setItem(FAV_KEY, JSON.stringify(list.slice(0, 100))); } catch { /* stockage indisponible */ } }
function useFavs() {
  const [favs, setFavs] = useState<TerminalToken[]>([]);
  useEffect(() => { setFavs(readFavs()); }, []);
  const toggle = useCallback((t: TerminalToken) => {
    setFavs((cur) => { const next = cur.some((x) => x.mint === t.mint) ? cur.filter((x) => x.mint !== t.mint) : [t, ...cur]; writeFavs(next); return next; });
  }, []);
  return { favs, isFav: (m: string) => favs.some((x) => x.mint === m), toggle };
}

// ── Petits éléments ───────────────────────────────────────────────────────────
function Logo({ src: first, alt2 = null, sym, size = "size-12" }: { src: string | null; alt2?: string | null; sym: string; size?: string }) {
  // Image qui ne charge pas (lien mort, site qui bloque) : une autre source, puis la première lettre du token
  const [dead, setDead] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const src = first && dead !== first ? first : alt2;
  // eslint-disable-next-line @next/next/no-img-element
  return src && bad !== src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => (src === first && alt2 && alt2 !== first ? setDead(first) : setBad(src))} className={`${size} shrink-0 rounded-full bg-muted object-cover`} />
    : <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-muted text-base font-bold text-foreground`}>{sym.slice(0, 1)}</span>;
}
function Tick({ className = "size-[18px]" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/verified.png" alt="Verified" className={`${className} shrink-0`} />;
}
function Change({ v, className = "" }: { v: number | null; className?: string }) {
  if (v == null) return null;
  const up = v >= 0;
  return <span className={`num inline-flex items-center gap-0.5 font-semibold ${up ? "text-up" : "text-down"} ${className}`}><span className="text-[0.7em]">{up ? "▲" : "▼"}</span>{pct(v)}</span>;
}
function Sheet({ onClose, children, title, wide = false }: { onClose: () => void; children: React.ReactNode; title?: string; wide?: boolean }) {
  const { tr } = useT();
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className={`max-h-[92vh] w-full ${wide ? "max-w-2xl" : "max-w-md"} overflow-y-auto scrollbar-none rounded-t-[28px] border-t border-border bg-background px-4 pb-8 pt-2 md:rounded-[28px] md:border`}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[17px] font-bold">{title}</span>
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const NET_KEY = "om_terminal_chains";
/** Tokens ouverts depuis une liste (Pulse, recherche…) : la page du token garde leur logo et leurs chiffres dès l'ouverture */
const opened = new Map<string, TerminalToken>();
const FILTER_KEY = "om_terminal_filter";

// ── Page ──────────────────────────────────────────────────────────────────────
export function Terminal() {
  const { tr } = useT();
  const sp = useSearchParams();
  const mint = sp.get("mint") ?? "";
  const cParam = sp.get("chain") ?? "solana";
  const chain: TerminalChain = CHAINS.some((c) => c.id === cParam && c.ready) ? (cParam as TerminalChain) : "solana";
  const favs = useFavs();
  const router = useRouter();
  const [list, setList] = useState<TerminalToken[] | null>(null);
  // Réseaux choisis : on les retrouve à chaque retour sur le Terminal (stockés sur l'appareil)
  useEffect(() => {
    const cur = sp.get("chains");
    try {
      if (cur) { localStorage.setItem(NET_KEY, cur); return; }
      if (mint || sp.get("q") || sp.get("chain")) return;
      const saved = localStorage.getItem(NET_KEY);
      if (saved && saved !== "all") router.replace(`/terminal?chains=${saved}`);
    } catch { /* stockage indisponible */ }
  }, [sp, mint, router]);
  // Ordinateur : sans token choisi, on montre Solana (SOL)
  const dflt = { mint: SOL_MINT };
  // Ordinateur : la liste de gauche se replie à volonté (choix gardé) pour laisser toute la place au graphique
  const [listOpen, setListOpenRaw] = useState(true);
  // Sans choix gardé : liste repliée sur les écrans de moins de 1536 px, sinon le graphique et les infos sont écrasés
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("om_term_list"); } catch { /* ignore */ }
    if (saved === "0" || (saved == null && window.innerWidth < 1536)) setListOpenRaw(false);
  }, []);
  const setListOpen = (v: boolean) => { setListOpenRaw(v); try { localStorage.setItem("om_term_list", v ? "1" : "0"); } catch { /* ignore */ } };
  // Ordinateur : la liste s'élargit et pousse le graphique pour montrer les tokens en tableau (comme DexScreener)
  const [wide, setWide] = useState(false);
  useEffect(() => { if (wide) setListOpenRaw(true); }, [wide]);
  return (
    <div className={`relative mx-auto pb-28 md:pb-10 lg:grid lg:gap-6 lg:px-4 lg:pt-4 ${wide ? "max-w-[1680px] lg:grid-cols-[minmax(0,1fr)]" : listOpen ? "max-w-[1600px] lg:grid-cols-[340px_minmax(0,1fr)] 2xl:grid-cols-[400px_minmax(0,1fr)]" : "max-w-[1680px] lg:grid-cols-[minmax(0,1fr)] lg:pl-14"}`}>
      {!listOpen && (
        <button onClick={() => setListOpen(true)} title={tr("Show the token list")} aria-label={tr("Show the token list")}
          className="absolute left-3 top-4 z-30 hidden size-9 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground hover:text-foreground lg:flex">
          <PanelLeftOpen className="size-[18px]" />
        </button>
      )}
      <div className={`${mint && !wide ? "hidden lg:block" : ""} ${listOpen || wide ? "" : "lg:hidden"} relative lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:overflow-y-auto lg:[scrollbar-width:none]`}>
        {!wide && <button onClick={() => setListOpen(false)} title={tr("Hide the token list")} aria-label={tr("Hide the token list")}
          className="absolute right-0 top-[64px] z-30 hidden size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:flex">
          <PanelLeftClose className="size-[18px]" />
        </button>}
        <Home wide={wide} onWide={setWide} key={sp.get("chains") ?? "all"} selected={(sp.get("chains") ?? "").split(",").filter((c) => CHAINS.some((x) => x.id === c && x.ready)) as TerminalChain[]} favs={favs} active={mint} onList={setList} initialQ={sp.get("q") ?? ""} />
      </div>
      {wide ? null : mint ? <TokenView key={mint} mint={mint} chain={chain} fromList={list?.find((t) => t.mint === mint) ?? favs.favs.find((t) => t.mint === mint) ?? opened.get(mint) ?? null} favs={favs} />
        : dflt ? <div className="hidden lg:block"><TokenView key={dflt.mint} mint={dflt.mint} chain="solana" fromList={null} favs={favs} /></div>
        : <div className="hidden items-center justify-center text-muted-foreground lg:flex"><EmptyPick /></div>}
    </div>
  );
}

function EmptyPick() {
  const { tr } = useT();
  return <p className="text-sm">{tr("Pick a token to see its chart")}</p>;
}

// ── Accueil ───────────────────────────────────────────────────────────────────
function Home({ selected, favs, active, onList, initialQ, wide = false, onWide }: { selected: TerminalChain[]; favs: ReturnType<typeof useFavs>; active: string; onList: (l: TerminalToken[]) => void; initialQ: string; wide?: boolean; onWide?: (v: boolean) => void }) {
  const { tr } = useT();
  const router = useRouter();
  const [tab, setTab] = useState<"favs" | "tokens" | "positions" | "updown">("tokens");
  const [filter, setFilterRaw] = useState<"trending" | "crypto" | "new" | "volume" | "dsol20" | "psol20" | "clt20" | "pulse" | "stocks" | "om">("trending");
  const setFilter = (f: "trending" | "crypto" | "new" | "volume" | "dsol20" | "psol20" | "clt20" | "pulse" | "stocks" | "om") => { setFilterRaw(f); try { localStorage.setItem(FILTER_KEY, f); } catch { /* ignore */ } };
  useEffect(() => { try { const f = localStorage.getItem(FILTER_KEY); if (f === "trending" || f === "crypto" || f === "new" || f === "volume" || f === "dsol20" || f === "psol20" || f === "clt20" || f === "pulse" || f === "stocks" || f === "om") setFilterRaw(f); } catch { /* ignore */ } }, []);
  const [q, setQ] = useState(initialQ);
  const [searching, setSearching] = useState(!!initialQ);
  // Lien /terminal?list=om (ancien /launchpad) : ouvre l'onglet OM Launches
  const spList = useSearchParams().get("list");
  useEffect(() => { if (spList === "om") setFilterRaw("om"); }, [spList]);
  const [list, setList] = useState<TerminalToken[] | null>(null);
  const [err, setErr] = useState(false);
  const [netSheet, setNetSheet] = useState(false);
  const [fDex, setFDex] = useState(false);
  const [fSocial, setFSocial] = useState(false);
  const [fSite, setFSite] = useState(false);
  const adv = useAdvFilters();
  const [advSheet, setAdvSheet] = useState(false);
  const extra = `${fDex ? "&dex=paid" : ""}${fSocial ? "&social=1" : ""}${fSite ? "&site=1" : ""}`;
  const chainsQ = selected.length ? selected.join(",") : "all";

  useEffect(() => {
    if (tab !== "tokens" || ((filter === "pulse" || filter === "om") && !q.trim())) return;
    let live = true;
    setList(null); setErr(false);
    const query = q.trim().replace(/^\$/, "");
    const url = filter === "dsol20" || filter === "psol20" || filter === "clt20" || filter === "stocks" ? `/api/terminal?list=${filter}${query.length >= 2 ? `&q=${encodeURIComponent(query)}` : ""}`
      : query.length >= 2 ? `/api/terminal?chains=${chainsQ}&q=${encodeURIComponent(query)}${extra}` : `/api/terminal?chains=${chainsQ}&list=${filter}${extra}`;
    // silent = rafraîchissement automatique : la liste se met à jour sans clignoter ni se vider
    const load = async (silent: boolean) => {
      try {
        const r = await fetch(url);
        const j = await r.json();
        if (!live) return;
        if (silent && !(j.tokens ?? []).length) return;
        setList(j.tokens ?? []); setErr(!r.ok); onList(j.tokens ?? []);
      } catch { if (live && !silent) { setList([]); setErr(true); } }
    };
    const t = setTimeout(() => load(false), query ? 350 : 0);
    const every = setInterval(() => { if (document.visibilityState === "visible") load(true); }, filter === "stocks" ? 120_000 : filter === "new" && !query ? 12_000 : 20_000);
    return () => { live = false; clearTimeout(t); clearInterval(every); };
  }, [tab, filter, q, onList, chainsQ, extra]);

  const open = (m: string, t?: TerminalToken) => {
    if (t?.href) { router.push(t.href); return; }
    if (t) opened.set(m, t);
    const c = t?.chain ?? "solana";
    router.push(`/terminal?${c !== "solana" ? `chain=${c}&` : ""}mint=${m}`, { scroll: true });
  };
  // Glisser de gauche à droite pour changer d'onglet (Favoris, Tokens, Positions, Up/Down)
  const TAB_ORDER = ["favs", "tokens", "positions", "updown"] as const;
  const swipeTab = useCallback((d: 1 | -1) => setTab((t) => TAB_ORDER[Math.min(TAB_ORDER.length - 1, Math.max(0, TAB_ORDER.indexOf(t as typeof TAB_ORDER[number]) + d))]), []);
  useSwipe(swipeTab, !wide);
  // Longues listes (Stocks : plus de 700) : 60 lignes, puis la suite en descendant
  const [count, setCount] = useState(60);
  useEffect(() => { setCount(60); }, [tab, filter, q, chainsQ]);
  const more = useRef<HTMLDivElement>(null);
  const rows = tab === "favs" ? favs.favs : list && list.filter(adv.pass);
  const left = (rows?.length ?? 0) > count;
  useEffect(() => {
    const el = more.current;
    if (!el || !left) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setCount((n) => n + 60); }, { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [left, count, tab]);
  // Ordinateur : la liste en tableau plein écran, avec toutes les infos (comme GMGN)
  const closeWide = useCallback(() => onWide?.(false), [onWide]);
  const tableTabs = ([["trending", tr("Trending")], ["crypto", tr("Crypto")], ["stocks", tr("Stocks")], ["new", tr("New")], ["volume", tr("Top volume")]] as const).map(([k, label]) => ({ key: k, label, on: filter === k, pick: () => { setTab("tokens"); setFilter(k); } }));
  // Tableau large : il remplace la colonne et pousse le graphique (le chargement de la liste continue)
  if (wide) return (
    <div className="hidden h-full lg:block">
      {rows ? <TokenTable inline rows={rows} active={active} onClose={closeWide} onOpen={(t) => { onWide?.(false); open(t.mint, t); }} tabs={tableTabs} />
        : <div className="space-y-2 pt-16">{Array.from({ length: 10 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/40" />)}</div>}
    </div>
  );

  return (
    <div className="px-4 pt-3 lg:px-0 lg:pt-0">
      <BalanceCard />
      <TopTraders />
      {/* Admin seulement : publier un Top 10 */}
      <div className="mt-3 flex justify-end empty:hidden"><TopPublisher /></div>

      {/* Onglets et une seule ligne de filtres : ils restent fixés en haut une fois atteints, la liste glisse dessous.
          Glisser de côté sur la liste change d'onglet. */}
      <div className="tabs-stick sticky top-[64px] z-20 -mx-4 mt-4 bg-background px-4 lg:top-0 lg:mx-0 lg:px-0">
        <div className="flex border-b border-border">
          {([["favs", tr("Favorites")], ["tokens", tr("Tokens")], ["positions", tr("Positions")], ["updown", "Up/Down"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 py-3 text-[16px] font-bold ${tab === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>
              {k === "favs" && <Star className="size-4" />}{label}
            </button>
          ))}
        </div>
        {tab === "tokens" && (searching ? (
          <div className="relative py-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search a token or paste a mint")}
              className="h-10 w-full rounded-full bg-muted pl-9 pr-10 text-[15px] outline-none placeholder:text-muted-foreground" />
            <button onClick={() => { setQ(""); setSearching(false); }} aria-label={tr("Close")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><X className="size-4" /></button>
          </div>
        ) : (
          <div className="flex items-center gap-1 py-2">
            {/* Fixes à gauche : réseaux et filtres, recherche */}
            <button onClick={() => setNetSheet(true)} aria-label={tr("Filter by network")} className={`relative flex size-9 shrink-0 items-center justify-center rounded-full ${selected.length ? "bg-foreground text-background" : "text-foreground hover:bg-muted"}`}>
              <SlidersHorizontal className="size-[18px]" />
            </button>
            <button onClick={() => setSearching(true)} aria-label={tr("Search")} className="flex size-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"><Search className="size-[18px]" /></button>
            <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
            {/* Le reste défile de côté */}
            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [mask-image:linear-gradient(to_right,#000_92%,transparent)] [scrollbar-width:none]">
              {([["trending", tr("Trending")], ["om", "OM Launches"], ["pulse", "Pulse"], ["new", tr("New")], ["volume", tr("Top volume")], ["crypto", tr("Crypto")], ["stocks", tr("Stocks")]] as const).map(([k, label]) => (
                <button key={k} onClick={() => setFilter(k)} className={CHIP(filter === k)}>{label}</button>
              ))}
              {([["dsol20", "/chains/doge-solana.png", "DSOL-20"], ["psol20", "/pepe.png", "PSOL-20"], ["clt20", "/clawdtrust-coin.png", "CLT-20"]] as const).map(([k, logo, label]) => (
                <button key={k} onClick={() => setFilter(k)} className={CHIP(filter === k)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo} alt="" className="size-[18px] rounded-full object-cover" />{label}
                </button>
              ))}
              <Link href="/drc20" className={CHIP(false)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/chains/dogecoin.png" alt="" className="size-[18px] rounded-full" />DRC-20
              </Link>
              <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
              <button onClick={() => setAdvSheet(true)} className={CHIP(adv.count > 0)}>{tr("Filters")}{adv.count > 0 && <span className="num">{adv.count}</span>}</button>
              {filter !== "pulse" && ([[fDex, setFDex, tr("Dex paid")], [fSocial, setFSocial, tr("Social networks")], [fSite, setFSite, tr("Website")]] as const).map(([on, set, label]) => (
                <button key={label} onClick={() => set(!on)} aria-pressed={on} className={CHIP(on)}>{label}</button>
              ))}
              <span className="w-6 shrink-0" />
            </div>
            {filter !== "pulse" && (
              <button onClick={() => { setQ(""); setSearching(false); if (filter === "om") setFilter("trending"); onWide?.(true); }} title={tr("Expand the list")} aria-label={tr("Expand the list")} className="hidden size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground lg:flex">
                <Maximize2 className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {tab === "tokens" && q.trim() && isMintLike(q.trim()) && (
        <button onClick={() => open(q.trim())} className="mt-3 w-full rounded-2xl bg-muted/60 px-4 py-3 text-left text-sm font-semibold hover:bg-muted">{tr("Open this mint")} <span className="font-mono text-muted-foreground">{short(q.trim())}</span></button>
      )}

      {tab === "updown" && <div className="mt-4"><UpDownSection compact /></div>}
      {tab === "positions" && <Positions onOpen={(m, c) => router.push(`/terminal?${c !== "solana" ? `chain=${c}&` : ""}mint=${m}`, { scroll: true })} />}

      {tab === "tokens" && filter === "om" && !q.trim() && <OmLaunches onOpen={(m, c) => router.push(`/terminal?${c !== "solana" ? `chain=${c}&` : ""}mint=${m}`, { scroll: true })} />}
      {tab === "tokens" && filter === "pulse" && !q.trim() && <PulseView onOpen={(t) => open(t.mint, t)} pass={adv.pass} />}

      <div className={`mt-1 ${tab === "updown" || tab === "positions" || (tab === "tokens" && (filter === "pulse" || filter === "om") && !q.trim()) ? "hidden" : ""}`}>
        {rows === null ? Array.from({ length: 8 }).map((_, i) => <div key={i} className="my-2 h-14 animate-pulse rounded-2xl bg-muted/40" />)
          : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {tab === "favs" ? tr("No token in your watchlist yet") : err ? tr("Market data unavailable") : tr("No token found")}
            </p>
          ) : rows.slice(0, count).map((t) => (
            <TradeFlash key={`${t.chain ?? "solana"}:${t.mint}`} v={t.price} className="rounded-2xl">
            <button onClick={() => { if (!t.soon) open(t.mint, t); }} disabled={t.soon} aria-disabled={t.soon || undefined}
              className={`flex w-full items-center gap-3 rounded-2xl px-1 py-3 text-left transition-colors ${t.mint === active ? "bg-muted" : t.soon ? "cursor-default" : "hover:bg-muted/40"}`}>
              <span className="relative shrink-0">
                <Logo src={logoFor(t.mint, t.logo)} alt2={findLogo(t.chain, t.mint)} sym={t.symbol} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {(t.badge || selected.length !== 1) && <img src={t.badge ?? `/chains/${t.chain ?? "solana"}.png`} alt="" className="absolute -bottom-0.5 -right-0.5 size-[18px] rounded-full object-cover ring-2 ring-background" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[17px] font-bold text-foreground"><span className="truncate">{t.symbol}</span>{t.verified && <Tick />}{isRug(t) && <span className="shrink-0 rounded-md bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-wide text-white">RUG</span>}</p>
                <p className="num truncate text-[14px] text-muted-foreground">{t.issuer && <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">{t.issuer}</span>}{t.issuer && t.name ? <span className="mr-1.5">{t.name}</span> : null}{t.soon ? tr("Not launched yet") : <>{compact(t.mcap)} {tr("cap.")}</>}{t.dex?.paid && <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">{tr("Dex paid")}</span>}{(t.dex?.boost ?? 0) > 0 && <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground">{tr("Boost")}</span>}</p>
              </div>
              <div className="shrink-0 text-right">
                {t.soon ? <span className="rounded-full bg-muted px-3 py-1 text-[13px] font-bold text-foreground">{tr("Soon")}</span> : <>
                <p className="num text-[17px] font-bold text-foreground">{price(t.price)}</p>
                <Change v={t.change24h} className="text-[13px]" />
                </>}
              </div>
            </button>
            </TradeFlash>
          ))}
        {rows && rows.length > count && <div ref={more} aria-hidden className="h-14 animate-pulse rounded-2xl bg-muted/40" />}
      </div>
      {advSheet && <Sheet wide title={tr("Filters")} onClose={() => setAdvSheet(false)}><AdvFiltersForm value={adv.f} pads={[...new Set((list ?? []).map((t) => t.dexId).filter((x): x is string => !!x))]} presets={adv.presets} onPresets={adv.savePresets} onApply={(v) => { adv.save(v); setAdvSheet(false); }} /></Sheet>}
      {netSheet && <NetworkSheet selected={selected} onClose={() => setNetSheet(false)} list={filter} onPickList={(k) => { setFilter(k); setNetSheet(false); }} />}
    </div>
  );
}

/** « Filtrer par réseau » : tous les réseaux, ou une sélection (Elysium et Robinhood : liste et graphique, trading bientôt). */
function NetworkSheet({ selected, onClose, list, onPickList }: { selected: TerminalChain[]; onClose: () => void; list?: string; onPickList?: (k: "dsol20" | "psol20" | "clt20") => void }) {
  const { tr } = useT();
  const router = useRouter();
  const [pick, setPick] = useState<TerminalChain[]>(selected);
  const toggle = (c: TerminalChain) => setPick((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const save = () => {
    const ready = CHAINS.filter((c) => c.ready).map((c) => c.id);
    const all = pick.length === 0 || ready.every((c) => pick.includes(c));
    try { localStorage.setItem(NET_KEY, all ? "all" : pick.join(",")); } catch { /* ignore */ }
    router.push(all ? "/terminal" : `/terminal?chains=${pick.join(",")}`);
    onClose();
  };
  const Row = ({ icon, label, on, onClick, soon }: { icon: string; label: string; on: boolean; onClick?: () => void; soon?: boolean }) => (
    <button onClick={onClick} disabled={soon} className="flex w-full items-center gap-4 rounded-3xl bg-card px-5 py-4 text-left disabled:cursor-not-allowed">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={icon} alt="" className={`size-9 rounded-[10px] ${soon ? "opacity-40" : ""}`} />
      <span className={`flex-1 text-[19px] font-semibold ${soon ? "text-muted-foreground/60" : "text-foreground"}`}>{label}</span>
      {soon ? <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">{tr("Soon")}</span>
        : <span className={`flex size-7 items-center justify-center rounded-md ${on ? "bg-foreground text-background" : "border-2 border-muted-foreground/50"}`}>{on && <Check className="size-4" strokeWidth={3} />}</span>}
    </button>
  );
  return (
    <Sheet title={tr("Filter by network")} onClose={onClose}>
      <div className="space-y-3">
        <Row icon="/chains/mono/all.png" label={tr("All networks")} on={pick.length === 0} onClick={() => setPick([])} />
        {CHAINS.map((c) => <Row key={c.id} icon={`/chains/mono/${c.id}.png`} label={c.name === "BNB" ? "BNB Chain" : c.name === "Robinhood" ? "Robinhood Chain" : c.name} on={pick.includes(c.id)} onClick={() => toggle(c.id)} soon={!c.ready} />)}
      </div>
      {/* Tokens lancés sur OM en paire DOGE, PEPE ou ClawdTrust (Solana) : logos en noir et blanc comme les réseaux */}
      {onPickList && (
        <>
          <p className="mb-2 mt-5 px-1 text-[13px] font-semibold text-muted-foreground">{tr("OM pairs on Solana")}</p>
          <div className="space-y-3">
            {([["dsol20", "dogecoin", "DSOL-20 · DOGE"], ["psol20", "pepe", "PSOL-20 · PEPE"], ["clt20", "clt", "CLT-20 · ClawdTrust"]] as const).map(([k, icon, label]) => (
              <Row key={k} icon={`/chains/mono/${icon}.png`} label={label} on={list === k} onClick={() => onPickList(k)} />
            ))}
          </div>
        </>
      )}
      <button onClick={save} className="mt-5 h-14 w-full rounded-3xl bg-foreground text-[17px] font-bold text-background">{tr("Save")}</button>
    </Sheet>
  );
}

function BalanceCard() {
  const { tr } = useT();
  const { walletAddress, isAuthenticated } = useAuth();
  const sol = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");
  const [total, setTotal] = useState<number | null>(null);
  const [dep, setDep] = useState(false);
  const [copied, setCopied] = useState(false);
  // Connecté : plus de bouton « Connect », on montre le nom du compte
  const { data: me } = useQuery({ queryKey: ["wallet-profile", walletAddress], queryFn: () => getWalletProfile(walletAddress ?? ""), staleTime: 60_000, enabled: !!walletAddress && isAuthenticated });
  const who = me?.display_name || (me?.username ? `@${me.username}` : walletAddress ? `${walletAddress.slice(0, 4)}...${walletAddress.slice(-4)}` : "");
  useEffect(() => {
    if (!sol) { setTotal(null); return; }
    fetch("/api/bags").then((r) => (r.ok ? r.json() : null)).then((j) => setTotal(j?.total ?? null)).catch(() => {});
  }, [sol, walletAddress]);
  const [i, d] = (total ?? 0).toFixed(2).split(".");
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <Link href="/dashboard/launchpad" className="min-w-0">
        <p className="num text-[40px] font-bold leading-none tracking-tight text-foreground">${Number(i).toLocaleString("en-US")}<span className="text-muted-foreground">.{d}</span></p>
        <p className="mt-1.5 truncate text-[14px] text-muted-foreground">{isAuthenticated ? <>{tr("Your bags")}{who && <> · <span className="font-semibold text-foreground">{who}</span></>}</> : tr("Connect to see your bags")}</p>
      </Link>
      {sol ? (
        <button onClick={() => setDep(true)} className="h-12 shrink-0 rounded-2xl bg-foreground px-6 text-[16px] font-bold text-background">{tr("Deposit")}</button>
      ) : !isAuthenticated && (
        <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-12 shrink-0 rounded-2xl bg-foreground px-6 text-[16px] font-bold text-background">{tr("Connect")}</button>
      )}
      {dep && walletAddress && (
        <Sheet title={tr("Deposit")} onClose={() => setDep(false)}>
          <p className="text-sm text-muted-foreground">{tr("Send SOL or USDC on Solana to your wallet address:")}</p>
          <div className="mt-3 break-all rounded-2xl bg-muted p-4 font-mono text-[14px] text-foreground">{walletAddress}</div>
          <button onClick={() => navigator.clipboard.writeText(walletAddress).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
            className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-foreground font-bold text-background">
            <CopyGlyph done={!!copied} className="size-4" />{copied ? tr("Copied") : tr("Copy address")}
          </button>
          <p className="mt-3 text-xs text-muted-foreground">{tr("Only send tokens on the Solana network. Funds sent from another network can be lost.")}</p>
        </Sheet>
      )}
    </div>
  );
}

type Trader = { kind?: "earn" | "trade"; wallet: string; usd: number; name: string | null; avatar: string | null; token?: string | null };
function TopTraders() {
  const { tr } = useT();
  const [rows, setRows] = useState<Trader[]>([]);
  useEffect(() => { fetch("/api/terminal/top-traders").then((r) => r.json()).then((j) => setRows(j.traders ?? [])).catch(() => {}); }, []);
  if (rows.length === 0) return null;
  return (
    <div className="mt-3">
      <p className="mb-2 flex items-center justify-end gap-1.5 text-[14px] font-semibold text-muted-foreground"><Trophy className="size-4" />{tr("Top traders")}</p>
      {/* Bande qui défile toute seule (pause au survol ou au toucher) */}
      <div className="group -mx-4 overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_5%,#000_95%,transparent)] lg:mx-0">
        <div className="flex w-max gap-2.5 px-4 [animation:tt-marquee_var(--tt-dur)_linear_infinite] group-hover:[animation-play-state:paused] group-active:[animation-play-state:paused] lg:px-0" style={{ ["--tt-dur" as string]: `${Math.max(20, rows.length * 5)}s` }}>
          {[...rows, ...rows].map((t, i) => (
            <Link key={`${t.wallet}-${i}`} href={`/profile/${t.wallet}`} aria-hidden={i >= rows.length} tabIndex={i >= rows.length ? -1 : 0} className="w-40 shrink-0 rounded-2xl bg-muted/50 p-3">
              <p className="flex items-center gap-2 truncate text-[14px] font-semibold text-foreground">
                {t.avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumb(t.avatar, 20)} alt="" className="size-5 rounded-full object-cover" />
                  : <span className="size-5 rounded-full bg-muted" />}
                <span className="truncate">{t.name ?? short(t.wallet)}</span>
              </p>
              <p className="num mt-2 flex items-center gap-1.5 text-[18px] font-bold text-up">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.kind === "trade" && t.token && <img src={t.token} alt="" className="size-5 shrink-0 rounded-full object-cover" />}
                <span className="truncate">+${t.usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </p>
              <p className="text-[11px] text-muted-foreground">{t.kind === "trade" ? tr("realized on the Terminal") : tr("earned on OM")}</p>
            </Link>
          ))}
        </div>
      </div>
      <style>{`@keyframes tt-marquee{from{transform:translateX(0)}to{transform:translateX(calc(-50% - 5px))}}@media (prefers-reduced-motion: reduce){[style*="--tt-dur"]{animation:none!important}}`}</style>
    </div>
  );
}

// ── Page d'un token ───────────────────────────────────────────────────────────
type SwapToken = { verified: boolean | null; om_id: string | null; fee_bps: number; logo?: string | null };

function TokenView({ mint, chain, fromList, favs }: { mint: string; chain: TerminalChain; fromList: TerminalToken | null; favs: ReturnType<typeof useFavs> }) {
  const isSol = chain === "solana";
  const { tr } = useT();
  const router = useRouter();
  const { walletAddress, walletType, isAuthenticated } = useAuth();
  const [t, setT] = useState<TerminalToken | null>(fromList);
  const paired = usePairedStock(t?.quote, t?.chain ?? chain);
  const [info, setInfo] = useState<SwapToken | null>(null);
  const [range, setRangeRaw] = useState<TRange>("1D");
  // Les réglages du graphique restent après un rafraîchissement ou une reconnexion
  useEffect(() => { try { const v = localStorage.getItem("om_chart_range") as TRange | null; if (v && T_RANGES.includes(v)) setRangeRaw(v); } catch { /* ignore */ } }, []);
  const setRange = (v: TRange) => { setRangeRaw(v); try { localStorage.setItem("om_chart_range", v); } catch { /* ignore */ } };
  // Ligne par défaut ; le choix de l'utilisateur (ligne ou chandeliers) est retenu
  const [mode, setMode] = useState<ChartMode>("line");
  useEffect(() => { try { if (localStorage.getItem("om_chart_mode") === "candle") setMode("candle"); } catch { /* ignore */ } }, []);
  // Achats / ventes des autres utilisateurs sur le graphique (au choix, mémorisé)
  const [showTrades, setShowTrades] = useState(false);
  const [marks, setMarks] = useState<ChartMark[] | null>(null);
  useEffect(() => { try { if (localStorage.getItem("om_chart_trades") === "1") setShowTrades(true); } catch { /* ignore */ } }, []);
  useEffect(() => {
    if (!showTrades) { setMarks(null); return; }
    let off = false;
    fetch(`/api/terminal/trades?mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off) setMarks(j?.trades ?? []); }).catch(() => {});
    return () => { off = true; };
  }, [showTrades, mint]);
  const toggleTrades = () => setShowTrades((v) => { try { localStorage.setItem("om_chart_trades", v ? "0" : "1"); } catch { /* ignore */ } return !v; });
  const toggleMode = () => setMode((m) => { const n = m === "line" ? "candle" : "line"; try { localStorage.setItem("om_chart_mode", n); } catch { /* ignore */ } return n; });
  const [move, setMove] = useState<{ first: number; last: number } | null>(null);
  const [tab, setTab] = useState<"trades" | "holders" | "traders" | "orders" | "chill" | "predict" | "feed" | "about">("trades");
  const [holderCount, setHolderCount] = useState<number | null>(null);
  useEffect(() => {
    setHolderCount(null);
    if (mint === SOL_MINT) return;
    let off = false;
    fetch(`/api/terminal/holder-count?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && typeof j?.count === "number") setHolderCount(j.count); }).catch(() => {});
    return () => { off = true; };
  }, [chain, mint]);
  const [shareCard, setShareCard] = useState<{ wallet: string | null } | null>(null);
  const [sheet, setSheet] = useState<"swap" | "quick" | "alert" | "limit" | null>(null);
  const [boosting, setBoosting] = useState(false);
  const [preset, setPresetRaw] = useState<LimitPreset | null>(null);
  // Ordre préparé depuis le graphique : gardé 30 min (rafraîchissement, connexion du wallet)
  const PKEY = `om_limit_preset:${mint}`;
  const setPreset = (v: LimitPreset | null) => { setPresetRaw(v); try { if (v) localStorage.setItem(PKEY, JSON.stringify(v)); else localStorage.removeItem(PKEY); } catch { /* ignore */ } };
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(`om_limit_preset:${mint}`) ?? "null") as LimitPreset | null; setPresetRaw(v && Date.now() - v.n < 30 * 60_000 ? v : null); } catch { setPresetRaw(null); }
  }, [mint]);
  const [waitLimit, setWaitLimit] = useState(false);
  // Ordinateur : colonne de trading à droite (Swap ou Limite), choix gardé
  const [deskTab, setDeskTabRaw] = useState<"swap" | "limit">("swap");
  useEffect(() => { try { if (localStorage.getItem("om_desk_trade_tab") === "limit") setDeskTabRaw("limit"); } catch { /* ignore */ } }, []);
  const setDeskTab = (v: "swap" | "limit") => { setDeskTabRaw(v); try { localStorage.setItem("om_desk_trade_tab", v); } catch { /* ignore */ } };
  // Téléphone : chaque bouton ouvre sa fenêtre ; un 2e appui la ferme
  const toggleSheet = (k: "swap" | "quick" | "limit") => setSheet((cur) => (cur === k ? null : k));
  const openLimit = () => { if (desk) setDeskTab("limit"); else setSheet("limit"); };
  useEffect(() => { if (waitLimit && isAuthenticated && walletAddress && !walletAddress.startsWith("0x")) { setWaitLimit(false); openLimit(); } }, [waitLimit, isAuthenticated, walletAddress]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ordinateur : graphique pro avec outils de dessin (le téléphone garde le graphique simple)
  const [desk, setDesk] = useState(false);
  // Ordinateur : les trades sont sous l'achat, l'onglet du centre s'ouvre sur les holders
  useEffect(() => { if (desk) setTab((x) => (x === "trades" ? "holders" : x)); }, [desk]);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setDesk(m.matches);
    on(); m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const [copied, setCopied] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // Lien « vendre » (alerte stop-loss / take-profit) : ouvre directement la vente
  const sp2 = useSearchParams();
  const sellOpen = sp2.get("sell") === "1";
  const buyOpen = sp2.get("buy") === "1";
  // Depuis la recherche : boutons Acheter / Vendre qui ouvrent directement l'échange
  useEffect(() => { if (sellOpen || buyOpen) setSheet("swap"); }, [sellOpen, buyOpen]);

  // Token sans pool connue (onglet Crypto, BAGS) : on cherche sa pool pour le graphique
  const needPool = !!t && !t.pool && !t.href && chain !== "arc";
  useEffect(() => {
    if (!needPool) return;
    let off = false;
    fetch(`/api/terminal/pool?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => r.json()).then((j) => { if (!off && j.pool) setT((x) => (x ? { ...x, pool: j.pool } : x)); }).catch(() => {});
    return () => { off = true; };
  }, [needPool, chain, mint]);

  useEffect(() => {
    if (fromList) return;
    fetch(`/api/terminal?chain=${chain}&q=${mint}`).then((r) => r.json()).then((j) => {
      const found = (j.tokens ?? []).find((x: TerminalToken) => x.mint.toLowerCase() === mint.toLowerCase());
      // SOL est presque toujours le token de cotation : on prend la grande pool SOL/USDC de Raydium pour son graphique
      const sol = mint === SOL_MINT ? { mint, symbol: "SOL", name: "Solana", logo: "/chains/solana.png", price: null, change24h: null, volume24h: null, mcap: null, liquidity: null, pool: SOL_USDC_POOL, createdAt: null, chain: "solana" as const, verified: true } : null;
      setT(sol ? { ...sol, ...(found ?? {}), pool: SOL_USDC_POOL, logo: found?.logo ?? sol.logo } : found ? { ...found, logo: found.logo ?? null } : { mint, symbol: short(mint), name: short(mint), logo: null, price: null, change24h: null, volume24h: null, mcap: null, liquidity: null, pool: "", createdAt: null });
    }).catch(() => {});
  }, [mint, fromList]);
  // Chiffres complets (capitalisation, liquidité, volume, date de la pool) : DexScreener puis GeckoTerminal
  const loaded = !!t;
  useEffect(() => {
    if (!loaded || chain === "arc") return;
    let off = false;
    fetch(`/api/terminal/stats?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)).then((j) => {
      const s = j?.stats;
      if (off || !s) return;
      setT((x) => x ? {
        ...x,
        price: x.price ?? s.price, mcap: x.mcap || s.mcap, volume24h: x.volume24h ?? s.volume24h, change24h: x.change24h ?? s.change24h,
        liquidity: s.liquidity ?? x.liquidity, createdAt: s.createdAt ?? x.createdAt, pool: x.pool || s.pool || "",
        dex: s.dex ? { ...s.dex, paid: s.dex.paid ?? x.dex?.paid ?? false } : x.dex,
      } : x);
    }).catch(() => {});
    return () => { off = true; };
  }, [loaded, chain, mint]);
  useEffect(() => { if (isSol) fetch(`/api/swap/token?mint=${mint}`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.token && setInfo(j.token)).catch(() => {}); }, [mint, isSol]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 170);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const onChart = useCallback((first: number, last: number) => setMove({ first, last }), []);
  const [hover, setHover] = useState<{ value: number; time: number } | null>(null);
  const onHover = useCallback((p: { value: number; time: number } | null) => setHover(p), []);
  // Grand chiffre : capitalisation (par défaut, comme GMGN) ou prix, au choix et retenu
  const [showMc, setShowMc] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("om_show_mc") === "0") setShowMc(false); } catch { /* ignore */ } }, []);
  const toggleMc = () => setShowMc((v) => { try { localStorage.setItem("om_show_mc", v ? "0" : "1"); } catch { /* ignore */ } return !v; });
  const ath = useAth(t?.pool, GT_NET[chain] ?? undefined);

  if (!t) return <div className="m-4 h-[70vh] animate-pulse rounded-3xl bg-muted/30" />;

  const live = hover?.value ?? move?.last ?? t.price;
  const diff = move && live != null ? live - move.first : null;
  const diffPct = move && live != null && move.first > 0 ? ((live - move.first) / move.first) * 100 : null;
  const rangeLabel = hover
    ? new Date(hover.time * 1000).toLocaleString(undefined, range === "ALL" || range === "7D" ? { day: "numeric", month: "short", year: "numeric", hour: range === "7D" ? "2-digit" : undefined, minute: range === "7D" ? "2-digit" : undefined } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : range === "LIVE" ? "30m" : range === "ALL" ? tr("all") : range.toLowerCase();
  // Capitalisation à l'instant survolé (prix survolé / prix actuel)
  const mcapShown = hover && t.price && t.mcap ? t.mcap * (hover.value / t.price) : t.mcap;
  const fav = favs.isFav(mint);
  // Partage : la carte de gains du wallet connecté sur ce token (s'il l'a tradé), sinon le lien du token
  const share = async () => {
    const w = isAuthenticated && walletAddress ? walletAddress : null;
    let has = false;
    if (w) has = await fetch(`/api/share/has-trades?wallet=${encodeURIComponent(w)}&mint=${encodeURIComponent(mint)}`).then((r) => r.json()).then((j) => !!j.has).catch(() => false);
    setShareCard(has && w ? { wallet: w } : { wallet: null });
  };

  return (
    // Ordinateur : chaque zone (graphique et onglets, achat et trades) défile seule, sans entraîner l'autre
    <div className="min-w-0 pb-28 lg:flex lg:h-[calc(100vh-2rem)] lg:flex-col lg:pb-0">
      <ShareSheet
        open={!!shareCard}
        onClose={() => setShareCard(null)}
        portrait
        fileName={`omdot-${t.symbol.toLowerCase()}.png`}
        // Carte de gains du wallet s'il a tradé ce token, sinon carte du token (même style) : jamais un simple lien
        images={[shareCard?.wallet ? `/api/og/trade/${encodeURIComponent(shareCard.wallet)}?mint=${encodeURIComponent(mint)}` : `/api/og/token/${encodeURIComponent(mint)}?chain=${chain}${t.pool ? `&pool=${encodeURIComponent(t.pool)}` : ""}`]}
        url={shareCard?.wallet
          ? `/share/trade/${encodeURIComponent(shareCard.wallet)}?mint=${encodeURIComponent(mint)}`
          : `/share/token/${encodeURIComponent(mint)}?chain=${chain}`}
        text={shareCard?.wallet ? tr("My trade on ${symbol} on OMdotfun", { symbol: t.symbol }) : tr("${symbol} on OMdotfun", { symbol: t.symbol })}
        perks={TOKEN_PERKS}
      />
      {/* En-tête */}
      <div className="sticky top-16 z-20 flex items-center gap-2 bg-background px-3 py-2 lg:top-0">
        <button onClick={() => router.push("/terminal")} aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground lg:hidden"><ChevronLeft className="size-6" /></button>
        <Logo src={logoFor(t.mint, t.logo ?? info?.logo ?? null)} alt2={findLogo(chain, t.mint)} sym={t.symbol} size="size-11" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[18px] font-bold text-foreground"><span className="truncate">{t.symbol}</span>{(t.verified || info?.verified) && <Tick className="size-5" />}{paired && <a href={`/terminal?mint=${paired.mint}`} title={`${paired.symbol} chart`} aria-label={`${paired.symbol} chart`} className="flex shrink-0 items-center gap-1"><StockLogo s={paired} /></a>}{isRug(t) && <span className="shrink-0 rounded-md bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-wide text-white">RUG</span>}</p>
          <button onClick={() => navigator.clipboard.writeText(mint).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
            className="flex max-w-full items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
            <span className="truncate">{t.name}</span><CopyGlyph done={!!copied} className="size-3 shrink-0" />
          </button>
        </div>
        {scrolled ? (
          <div className="shrink-0 text-right">
            <p className="num text-[16px] font-bold text-foreground">{price(live)}</p>
            {diffPct != null && <Change v={diffPct} className="text-xs" />}
          </div>
        ) : (
          <div className="flex shrink-0 items-center">
            {/* Ordinateur : Buy et Limit en haut à droite, la colonne de droite suit ce choix */}
            {desk && isSol && (
              <div className="mr-2 hidden items-center gap-2 lg:flex">
                {(["swap", "limit"] as const).map((k) => (
                  <button key={k} onClick={() => setDeskTab(k)}
                    className={`h-10 rounded-full px-6 text-[15px] font-bold ${deskTab === k ? "bg-foreground text-background" : "border border-border text-foreground hover:bg-muted"}`}>
                    {k === "swap" ? tr(mint === AURA_MINT ? "Top up" : "Buy") : mint === SOL_MINT ? tr("Limit") : tr("Limit and TWAP")}
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => favs.toggle(t)} aria-label={tr("Favorites")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
              <Star className={`size-[22px] ${fav ? "fill-foreground text-foreground" : ""}`} />
            </button>
            {GT_NET[chain] && chain !== "arc" && mint !== SOL_MINT && (
              <button onClick={(e) => { swingBell(e.currentTarget); if (isAuthenticated) setSheet("alert"); else window.dispatchEvent(new CustomEvent("open-wallet-connect")); }} aria-label={tr("Price alert")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><Bell className="size-[21px]" /></button>
            )}
            {!t.soon && (
              <button onClick={() => setBoosting(true)} aria-label={tr("Boost")} title={tr("Boost")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><Rocket className="size-[21px]" /></button>
            )}
            <button onClick={share} aria-label={tr("Share")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><Share2 className="size-[21px]" /></button>
            {boosting && <BoostTokenSheet chain={chain} mint={mint} symbol={t.symbol} onClose={() => setBoosting(false)} />}
          </div>
        )}
      </div>

      <div className={`lg:grid lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:gap-5 ${isSol && mint !== SOL_MINT ? "lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_460px]" : "lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]"}`}>
        <div className="min-w-0 lg:overflow-y-auto lg:overscroll-contain lg:pb-8 lg:[scrollbar-width:thin]">
          {/* Capitalisation (ou prix), variation depuis le lancement, ATH avec sa barre */}
          {(() => {
            const kmc = t.mcap && t.price ? t.mcap / t.price : null;
            const big = showMc && mcapShown ? compact(mcapShown) : price(live);
            const athMc = ath && kmc ? ath.athPrice * kmc : null;
            const sinceLaunch = ath && ath.launchPrice > 0 && live ? ((live - ath.launchPrice) / ath.launchPrice) * 100 : null;
            const athPct = athMc && mcapShown ? (mcapShown / athMc) * 100 : null;
            return (
              <div className="flex items-start justify-between gap-3 px-4 pt-3">
                <div className="min-w-0 flex-1">
                  {/* La variation depuis le lancement va à côté de « Prix » : elle ne chevauche plus un prix long */}
                  <div className="flex items-center gap-2">
                    <button onClick={toggleMc} className="flex items-center gap-1 text-[13px] font-semibold text-muted-foreground">
                      {showMc ? "MC" : tr("Price")}<ArrowLeftRight className="size-3.5" />
                    </button>
                    {sinceLaunch != null && !hover && <span className={`num text-[13px] font-semibold ${sinceLaunch >= 0 ? "text-up" : "text-down"}`}>{sinceLaunch >= 0 ? "+" : ""}{compactPct(sinceLaunch)}</span>}
                  </div>
                  <p className="num mt-0.5 truncate whitespace-nowrap text-[34px] font-bold leading-none tracking-tight text-foreground lg:text-[clamp(22px,2vw,30px)]">
                    {big}
                  </p>
                  {diff != null && diffPct != null && (
                    <p className={`num mt-2 text-[13px] font-semibold ${diff >= 0 ? "text-up" : "text-down"}`}>
                      {diff >= 0 ? "▲" : "▼"} {pct(diffPct)} <span className="font-normal text-muted-foreground">{rangeLabel}</span>
                    </p>
                  )}
                </div>
                <div className="w-[38%] max-w-[180px] shrink-0 pt-5 text-right">
                  {athMc ? (
                    <>
                      <p className="num text-[13px] text-muted-foreground">ATH <span className="font-bold text-foreground">{compact(athMc)}</span></p>
                      {athPct != null && <AthBar pct={athPct} />}
                    </>
                  ) : (
                    <>
                      <p className="num text-[16px] font-bold text-foreground">{showMc ? price(live) : compact(mcapShown)}</p>
                      <p className="text-[13px] text-muted-foreground">{showMc ? tr("Price") : tr("Market cap")}</p>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Infos du token sur une ligne (âge, réseaux, holders, top 10, dev, snipers, insiders, bundlers, LP, taxe…) */}
          <div className="mt-3 px-4"><TokenInsights t={t} chain={chain} mint={mint} /></div>
          {/* Bandeau des chiffres : défile sur mobile */}
          <div className="scrollbar-none mt-3 flex gap-x-6 overflow-x-auto border-y border-border px-4 py-2.5 lg:flex-wrap lg:border-0 lg:py-0">
            {([[tr("Pool info"), compact(t.liquidity, 2)], [tr("Volume 24h"), compact(t.volume24h, 2)], [tr("24h change"), t.change24h == null ? "-" : `${t.change24h >= 0 ? "+" : "-"}${pct(t.change24h)}`], ...(t.txns1h ? [[tr("1h TXs"), `${t.txns1h.buys + t.txns1h.sells}`] as const] : []), [tr("Pool created"), t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "-"]] as const).map(([k, v]) => (
              <div key={k} className="shrink-0"><p className="whitespace-nowrap text-[12px] text-muted-foreground">{k}</p><p className={`num text-[14px] font-semibold ${k === tr("24h change") && t.change24h != null ? (t.change24h >= 0 ? "text-up" : "text-down") : "text-foreground"}`}>{v}</p></div>
            ))}
          </div>
          {/* Graphique */}
          {desk && t.pool ? (
            <div className="mt-4 h-[560px] overflow-hidden">
              <ProChart showMc={showMc} mint={mint} chain={chain} pool={t.pool} title={`${t.symbol}`} logo={logoFor(t.mint, t.logo)} network={GT_NET[chain] ?? chain} mcapPerPrice={t.mcap && t.price ? t.mcap / t.price : null}
                onLevel={(p, label) => {
                  if (!isSol) { toast.error(tr("Limit orders are available on Solana tokens.")); return; }
                  const cur = live ?? t.price ?? 0;
                  // SOL : ordre limité contre USDC à un prix cible (pas de capitalisation)
                  const k = mint === SOL_MINT ? 1 : t.mcap && t.price ? t.mcap / t.price : 0;
                  if (!(k > 0) || !(cur > 0)) { toast.error(tr("Market cap not available for this token.")); return; }
                  setPreset({ side: p < cur ? "buy" : "sell", mcap: p * k, label, n: Date.now() });
                  // Pas connecté : l'ordre préparé est gardé et la fiche s'ouvre après la connexion
                  if (!(isAuthenticated && walletAddress && !walletAddress.startsWith("0x"))) { setWaitLimit(true); window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
                  openLimit();
                }} />
            </div>
          ) : mode === "candle" && t.pool ? (
            <div className="mt-3 h-[540px] overflow-hidden">
              <ProChart compact extra={<ChartMenu mode={mode} onMode={(m) => m !== mode && toggleMode()} />} showMc={showMc} mint={mint} chain={chain} pool={t.pool} title={`${t.symbol}`} logo={logoFor(t.mint, t.logo)} network={GT_NET[chain] ?? chain} mcapPerPrice={t.mcap && t.price ? t.mcap / t.price : null} />
            </div>
          ) : <div className="mt-4">{t.pool || t.price ? <TerminalLineChart mint={mint} chain={chain} pool={t.pool} range={range} mode={mode} marks={showTrades ? marks : null} onChange={onChart} onHover={onHover} network={GT_NET[chain] ?? chain} fallbackPrice={t.price} /> : <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">{tr("Chart unavailable")}</div>}</div>}
          <div className={`items-center justify-center gap-1 px-4 py-2 ${(desk && t.pool) || (mode === "candle" && t.pool) ? "hidden" : "flex"}`}>
            {!(mode === "candle" && t.pool) && T_RANGES.map((r) => (
              <button key={r} onClick={() => setRange(r)} className={`rounded-lg px-3 py-1.5 text-[13px] font-semibold ${range === r ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                {r === "LIVE" ? <span className="flex items-center gap-1">LIVE<span className="size-1.5 rounded-full bg-up" /></span> : r}
              </button>
            ))}
            {t.pool ? <ChartMenu mode={mode} onMode={(m) => m !== mode && toggleMode()} trades={showTrades} onTrades={toggleTrades} />
              : <button onClick={toggleTrades} aria-pressed={showTrades} aria-label={tr("Show buys and sells of OM users")}
                  className={`ml-1 rounded-lg px-2.5 py-1.5 ${showTrades ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}><ArrowDownUp className="size-[18px]" /></button>}
          </div>

          {/* Téléphone : boutons d'achat juste sous le graphique ; achat, achat rapide, limite et TWAP s'ouvrent dans leur propre fenêtre */}
          <div className="px-4 pb-1 pt-2 lg:hidden">
            {!isSol ? (
              isEvmChain(chain) || chain === "arc"
                ? <button onClick={() => toggleSheet("swap")} className="h-14 w-full rounded-2xl bg-foreground text-[17px] font-bold text-background">{tr(mint === AURA_MINT ? "Top up" : "Buy")} / {tr(mint === AURA_MINT ? "Convert" : "Sell")}</button>
                : <SoonTrade chain={chain} />
            ) : (
              <>
                <div className="mt-2 flex gap-2">
                  <button onClick={() => toggleSheet("swap")} className={`h-14 flex-1 rounded-2xl text-[17px] font-bold ${sheet === "swap" ? "border border-border text-foreground" : "bg-foreground text-background"}`}>{tr(mint === AURA_MINT ? "Top up" : "Buy")} / {tr(mint === AURA_MINT ? "Convert" : "Sell")}</button>
                  <button onClick={() => (isAuthenticated && walletAddress && !walletAddress.startsWith("0x") ? toggleSheet("quick") : window.dispatchEvent(new CustomEvent("open-wallet-connect")))} aria-pressed={sheet === "quick"}
                    aria-label={tr("Quick buy")} className={`flex size-14 items-center justify-center rounded-2xl ${sheet === "quick" ? "bg-foreground text-background" : "bg-muted text-foreground"}`}><Zap className="size-6 fill-current" /></button>
                  <button onClick={() => (isAuthenticated && walletAddress && !walletAddress.startsWith("0x") ? toggleSheet("limit") : window.dispatchEvent(new CustomEvent("open-wallet-connect")))} aria-pressed={sheet === "limit"}
                    aria-label={tr("Limit order")} className={`flex size-14 items-center justify-center rounded-2xl ${sheet === "limit" ? "bg-foreground text-background" : "bg-muted text-foreground"}`}><Crosshair className="size-6" /></button>
                </div>
              </>
            )}
          </div>

          {/* Ordinateur : historique des trades sous le graphique, avant l'avertissement */}
          {desk && GT_NET[chain] && (
            <div className="px-4 pt-3">
              <p className="mb-1 text-[17px] font-bold">{tr("Trades")}</p>
              <LiveTrades chain={chain} pool={t.pool} mint={mint} />
            </div>
          )}
          {/* Un seul bouton sous le graphique : sécurité et activité du dev */}

          {/* Détenteurs | Fil | À propos */}
          <div className="scrollbar-none mt-2 flex overflow-x-auto border-b border-border px-2">
            {([["trades", tr("Activity")], ["holders", holderCount ? `${tr(mint === AURA_MINT ? "Gamers" : "Holders")} (${holderCount >= 1e3 ? `${(holderCount / 1e3).toFixed(2)}K` : holderCount})` : tr(mint === AURA_MINT ? "Gamers" : "Holders")], ["traders", tr("Traders")], ...(isSol && mint !== SOL_MINT ? [["orders", tr("Orders")] as const] : []), ["chill", "Chill bags"], ["predict", tr("Predict")], ["feed", tr("Feed")], ["about", tr("About")]] as const).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className={`shrink-0 whitespace-nowrap px-3 border-b-2 py-3 text-[15px] font-bold ${k === "trades" ? "lg:hidden" : ""} ${tab === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>{label}</button>
            ))}
          </div>
          <div className="px-4 pt-3">
            {tab === "trades" && !desk && <LiveTrades chain={chain} pool={t.pool} mint={mint} />}
            {tab === "holders" && (mint === SOL_MINT
              ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">{tr("SOL is the native coin of Solana: millions of wallets hold it, so there is no top holders list.")}</p>
              : isSol || EVM_HOLDERS.includes(chain) ? <Holders mint={mint} chain={chain} price={live} />
              : chain === "arc" ? <TokenHolders mint={mint} chain="arc" />
              : <p className="py-8 text-center text-sm text-muted-foreground">{tr("Holders list not available on this network yet.")}</p>)}
            {tab === "traders" && <TradersTab chain={chain} pool={t.pool} mint={mint} />}
            {tab === "orders" && <OrdersTab mint={mint} signedIn={isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x")} onManage={openLimit} />}
            {tab === "feed" && <TokenFeed symbol={t.symbol} />}
            {tab === "chill" && <ChillBagsTab mint={mint} pool={t.pool} network={GT_NET[chain] ?? chain} mcapPerPrice={t.mcap && t.price ? t.mcap / t.price : null} mcNow={t.mcap ?? null} />}
            {tab === "predict" && <TokenPredictions mint={mint} symbol={t.symbol} mcap={t.mcap ?? null} logo={logoFor(t.mint, t.logo)} chain={chain} />}
            {tab === "about" && <About t={t} info={info} chain={chain} mint={mint} isSol={isSol} />}
          </div>
        </div>

        {/* Ordinateur : boîte de swap à droite */}
        <aside className="hidden lg:block lg:overflow-y-auto lg:overscroll-contain lg:pb-8 lg:[scrollbar-width:thin]">
          <div className="space-y-3">
            {isSol ? <>
              {deskTab === "limit"
                ? (isAuthenticated && walletAddress && !walletAddress.startsWith("0x") && walletType
                    ? <div className="rounded-2xl border border-border p-4"><LimitSheet mint={mint} symbol={t.symbol} mcap={t.mcap ?? null} walletType={walletType} preset={preset} activity /></div>
                    : <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-12 w-full rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Connect a Solana wallet")}</button>)
                : <SwapBox mint={mint} />}
            </> : isEvmChain(chain) ? <EvmSwapBox chain={chain} token={mint} /> : chain === "arc" ? <ArcBox token={mint} symbol={t.symbol} /> : <SoonTrade chain={chain} />}
          </div>
        </aside>
      </div>

      {sheet === "swap" && <Sheet title={`$${t.symbol}`} onClose={() => setSheet(null)}>{isEvmChain(chain) ? <EvmSwapBox chain={chain} token={mint} /> : chain === "arc" ? <ArcBox token={mint} symbol={t.symbol} /> : <SwapBox mint={mint} initialSide={sellOpen ? "sell" : "buy"} onSwapped={() => setSheet(null)} />}</Sheet>}
      {sheet === "limit" && walletType && <Sheet title={`${tr("Limit and TWAP")} $${t.symbol}`} onClose={() => { setSheet(null); setPreset(null); }}><LimitSheet mint={mint} symbol={t.symbol} mcap={t.mcap ?? null} walletType={walletType} preset={preset} /></Sheet>}
      {sheet === "quick" && walletType && <Sheet title={tr("Quick buy")} onClose={() => setSheet(null)}><QuickBuy mint={mint} symbol={t.symbol} feeBps={info?.fee_bps ?? 30} walletType={walletType} onDone={() => setSheet(null)} /></Sheet>}
      {/* Type de wallet perdu (stockage du navigateur vidé) : on le dit au lieu de ne rien ouvrir */}
      {(sheet === "limit" || sheet === "quick") && !walletType && (
        <Sheet title={sheet === "quick" ? tr("Quick buy") : tr("Limit and TWAP")} onClose={() => setSheet(null)}>
          <div className="py-6 text-center">
            <p className="text-[15px] text-muted-foreground">{tr("Your wallet session expired on this browser. Reconnect to continue.")}</p>
            <button onClick={() => { setSheet(null); window.dispatchEvent(new CustomEvent("open-wallet-connect")); }} className="mt-5 h-12 w-full rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Reconnect wallet")}</button>
          </div>
        </Sheet>
      )}
      {sheet === "alert" && <Sheet title={tr("Price alert")} onClose={() => setSheet(null)}><AlertSheet chain={chain} mint={mint} symbol={t.symbol} mcap={t.mcap ?? null} /></Sheet>}
    </div>
  );
}

function SoonTrade({ chain }: { chain: TerminalChain }) {
  const { tr } = useT();
  const name = CHAINS.find((c) => c.id === chain)?.name ?? chain;
  return (
    <button disabled className="h-14 w-full cursor-not-allowed rounded-2xl bg-muted text-[15px] font-bold text-muted-foreground">
      {tr("Trading on {chain} is coming soon", { chain: name })}
    </button>
  );
}

function Verified({ info }: { info: SwapToken | null }) {
  const { tr } = useT();
  if (!info) return null;
  return info.verified
    ? <p className="flex items-center justify-center gap-1.5 text-[13px] text-muted-foreground"><BadgeCheck className="size-4 text-up" />{info.om_id ? tr("Launched on OM") : tr("Verified token")}</p>
    : <p className="flex items-center justify-center gap-1.5 text-[13px] text-muted-foreground"><AlertTriangle className="size-4" />{tr("Unverified token, trade carefully")}</p>;
}

// Achat rapide : montants, glissement et frais de priorité choisis par l'utilisateur (gardés sur l'appareil)
type QuickCfg = { amounts: string[]; slippagePct: number; priority: "auto" | "fast" | "turbo" };
const QUICK_KEY = "om_quick_buy_v1";
const QUICK_DEFAULT: QuickCfg = { amounts: ["0.1", "0.25", "0.5", "1"], slippagePct: 3, priority: "auto" };
function readQuick(): QuickCfg {
  try {
    const v = JSON.parse(localStorage.getItem(QUICK_KEY) ?? "null") as QuickCfg | null;
    if (v && Array.isArray(v.amounts) && v.amounts.length === 4) return { ...QUICK_DEFAULT, ...v };
  } catch { /* stockage indisponible */ }
  return QUICK_DEFAULT;
}
function QuickBuy({ mint, symbol, feeBps, walletType, onDone }: { mint: string; symbol: string; feeBps: number; walletType: NonNullable<ReturnType<typeof useAuth>["walletType"]>; onDone: () => void }) {
  const { tr } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [cfg, setCfg] = useState<QuickCfg>(QUICK_DEFAULT);
  const [edit, setEdit] = useState(false);
  useEffect(() => { setCfg(readQuick()); }, []);
  const { walletAddress } = useAuth();
  // Solde SOL du wallet connecté (lu par le serveur : marche aussi pour les wallets créés avec X, GitHub ou Twitch)
  const [solBal, setSolBal] = useState<number | null>(null);
  const loadBal = useCallback(() => {
    if (!walletAddress || walletAddress.startsWith("0x")) return;
    fetch(`/api/solana/balance?wallet=${walletAddress}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (typeof j?.lamports === "number") setSolBal(j.lamports / 1e9); }).catch(() => {});
  }, [walletAddress]);
  useEffect(() => { loadBal(); const id = setInterval(loadBal, 20_000); return () => clearInterval(id); }, [loadBal]);
  const save = (v: QuickCfg) => { setCfg(v); try { localStorage.setItem(QUICK_KEY, JSON.stringify(v)); } catch { /* ignore */ } };
  async function buy(sol: string) {
    const raw = toRaw(sol, 9);
    if (!raw) return;
    setBusy(sol);
    try {
      const { executeSwap } = await import("@/lib/swap/client");
      const sig = await executeSwap({ inputMint: SOL_MINT, outputMint: mint, amount: raw, slippageBps: Math.round(cfg.slippagePct * 100), priority: cfg.priority }, walletType);
      loadBal();
      toast.success(tr("Bought {symbol}", { symbol }), { action: { label: "Solscan", onClick: () => window.open(`https://solscan.io/tx/${sig}`, "_blank", "noopener") } });
      onDone();
    } catch (e) {
      const m = (e as Error).message ?? "";
      if (!/reject|cancel|denied|declined/i.test(m)) toast.error(tr(m) || tr("Swap failed"));
    }
    setBusy(null);
  }
  if (edit) return <QuickSettings cfg={cfg} onSave={(v) => { save(v); setEdit(false); }} />;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{tr("One tap, then confirm in your wallet.")} {tr("Slippage {pct}%", { pct: cfg.slippagePct })} · {tr(cfg.priority === "auto" ? "Auto fee" : cfg.priority === "fast" ? "Fast" : "Turbo")}</p>
        <button onClick={() => setEdit(true)} aria-label={tr("Settings")} className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground"><SlidersHorizontal className="size-4" /></button>
      </div>
      <div className="mt-4 flex items-center justify-between rounded-2xl bg-muted/60 px-4 py-3">
        <span className="text-[13px] font-semibold text-muted-foreground">{tr("Available")}</span>
        <span className="num flex items-center gap-1.5 text-[16px] font-extrabold text-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/solana.png" alt="" className="size-4 rounded-full" />{solBal == null ? "…" : `${solBal.toLocaleString("en-US", { maximumFractionDigits: 4 })} SOL`}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {cfg.amounts.map((a, i) => (
          <button key={`${i}-${a}`} disabled={!!busy || (solBal != null && Number(a) > solBal)} onClick={() => buy(a)} className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-muted text-[18px] font-bold text-foreground hover:bg-muted/70 disabled:opacity-50">
            {busy === a ? <Mirage className="size-5" /> : <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/solana.png" alt="" className="size-5 rounded-full" />{a} SOL</>}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">{feeBps > 0 ? tr("OM fee {pct}% included, +1 OMERO per $1 swapped", { pct: feeBps / 100 }) : tr("0% OM fee (OM token)")}</p>
    </div>
  );
}

/** Protection anti-MEV (réglage de l'appareil, valable pour tous les swaps Solana) */
function MevToggle() {
  const { tr } = useT();
  const [on, setOn] = useState(true);
  useEffect(() => { setOn(mevOn()); }, []);
  return (
    <div>
      <button onClick={() => { setMev(!on); setOn(!on); }} className="flex w-full items-center justify-between rounded-xl bg-muted px-3.5 py-3">
        <span className="text-[14px] font-semibold text-foreground">{tr("MEV protection")}</span>
        <span className={`relative h-6 w-11 rounded-full transition-colors ${on ? "bg-foreground" : "bg-border"}`}><span className={`absolute top-0.5 size-5 rounded-full bg-background transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
      </button>
      <p className="mt-1.5 text-[12px] text-muted-foreground">{tr("Sends your swaps privately through Jito so bots cannot sandwich them. Costs a 0.00001 SOL tip.")}</p>
    </div>
  );
}

function QuickSettings({ cfg, onSave }: { cfg: QuickCfg; onSave: (v: QuickCfg) => void }) {
  const { tr } = useT();
  const [amounts, setAmounts] = useState(cfg.amounts);
  const [slip, setSlip] = useState(String(cfg.slippagePct));
  const [priority, setPriority] = useState(cfg.priority);
  const ok = amounts.every((a) => /^\d+(\.\d{1,9})?$/.test(a) && Number(a) > 0 && Number(a) <= 1000) && Number(slip) >= 0.1 && Number(slip) <= 20;
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{tr("Amounts (SOL)")}</p>
        <div className="grid grid-cols-4 gap-2">
          {amounts.map((a, i) => <input key={i} inputMode="decimal" value={a} onChange={(e) => setAmounts(amounts.map((x, j) => (j === i ? e.target.value.replace(",", ".") : x)))} className="num h-11 rounded-xl bg-muted px-2 text-center text-[15px] font-semibold outline-none" />)}
        </div>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{tr("Slippage")}</p>
        <div className="flex gap-2">
          {["1", "3", "5", "10"].map((v) => <button key={v} onClick={() => setSlip(v)} className={`h-10 flex-1 rounded-xl text-[14px] font-semibold ${slip === v ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>{v}%</button>)}
          <input inputMode="decimal" value={slip} onChange={(e) => setSlip(e.target.value.replace(",", "."))} className="num h-10 w-20 rounded-xl bg-muted px-2 text-center text-[14px] outline-none" aria-label={tr("Slippage")} />
        </div>
      </div>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{tr("Priority fee")}</p>
        <div className="flex gap-2">
          {(["auto", "fast", "turbo"] as const).map((v) => <button key={v} onClick={() => setPriority(v)} className={`h-10 flex-1 rounded-xl text-[14px] font-semibold ${priority === v ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>{tr(v === "auto" ? "Auto fee" : v === "fast" ? "Fast" : "Turbo")}</button>)}
        </div>
        <p className="mt-1.5 text-[12px] text-muted-foreground">{tr("Fast and Turbo pay more to land faster (about 0.00004 and 0.0002 SOL).")}</p>
      </div>
      <MevToggle />
      <button disabled={!ok} onClick={() => onSave({ amounts, slippagePct: Number(slip), priority })} className="h-12 w-full rounded-2xl bg-foreground text-[15px] font-bold text-background disabled:opacity-40">{tr("Save")}</button>
    </div>
  );
}

type Holder = { rank: number; owner: string; amount: number; pct: number; isProgram: boolean; name: string | null; avatar: string | null };
const EXPLORER: Partial<Record<TerminalChain, string>> = { ethereum: "https://etherscan.io", base: "https://basescan.org", arbitrum: "https://arbiscan.io", polygon: "https://polygonscan.com" };
const EVM_HOLDERS: TerminalChain[] = ["ethereum", "base", "arbitrum", "polygon", "robinhood"];
function Holders({ mint, chain, price: p }: { mint: string; chain: TerminalChain; price: number | null }) {
  const { tr } = useT();
  const [rows, setRows] = useState<Holder[] | null>(null);
  const [err, setErr] = useState(false);
  const [bundle, setBundle] = useState<{ wallets: string[]; pct: number } | null>(null);
  // Robots probables (snipers, rythme de machine) ; les wallets d'IA d'OM ne sont jamais comptés
  const [bots, setBots] = useState<{ wallets: { owner: string; kind: "sniper" | "bot" }[]; pct: number } | null>(null);
  const [view, setView] = useState<"list" | "bubbles">("list");
  const [detail, setDetail] = useState<"bundle" | "bots" | null>(null);
  const [related, setRelated] = useState<{ a: string; b: string }[]>([]);
  useEffect(() => {
    let off = false;
    if (chain !== "solana") return;
    fetch(`/api/launchpad/bundle/${mint}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d?.available && d.wallets?.length) setBundle({ wallets: d.wallets, pct: d.pct }); }).catch(() => {});
    fetch(`/api/terminal/links?mint=${mint}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d?.links?.length) setRelated(d.links); }).catch(() => {});
    fetch(`/api/terminal/bots?mint=${mint}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d?.available && d.wallets?.length) setBots({ wallets: d.wallets, pct: d.pct }); }).catch(() => {});
    return () => { off = true; };
  }, [mint, chain]);
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    const get = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject()));
    const main = chain === "solana" ? `/api/launchpad/holders/${mint}` : `/api/terminal/holders?chain=${chain}&token=${mint}`;
    // Gros token ou RPC limité : on retente en mode léger (20 plus gros comptes) avant d'abandonner
    get(main).catch(() => (chain === "solana" ? get(`${main}?light=1`) : Promise.reject()))
      .then((d) => { if (off) return; setRows(d.holders ?? []); if (!d.partial && typeof d.total === "number") setCount(d.total); else if (typeof d.total === "number" && d.total > 20) setCount(d.total); })
      .catch(() => { if (!off) setErr(true); });
    // Nombre exact de holders quand la liste n'en donne qu'une partie (ou ne répond pas)
    fetch(`/api/terminal/holder-count?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && typeof d?.count === "number") setCount(d.count); }).catch(() => {});
    return () => { off = true; };
  }, [mint, chain]);
  const total = count != null ? <p className="mb-1 text-sm font-bold text-foreground">{count.toLocaleString("en-US")} {tr(mint === AURA_MINT ? "Gamers" : "holders")}</p> : null;
  if (err) return <div className="py-8 text-center">{total}<p className="text-sm text-muted-foreground">{tr("Holders unavailable right now.")}</p></div>;
  if (!rows) return <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>;
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">{tr(mint === AURA_MINT ? "No Gamer yet." : "No holders yet.")}</p>;
  const people = rows.filter((h) => !h.isProgram);
  const bundleSet = new Set(bundle?.wallets ?? []);
  const botOf = new Map((bots?.wallets ?? []).map((b) => [b.owner, b.kind]));
  const byOwner = new Map(rows.map((h) => [h.owner, h]));
  // Détails d'un groupe (clic sur la pastille Bundle ou Bots)
  const group = detail === "bundle" ? (bundle?.wallets ?? []).map((o) => ({ owner: o, kind: tr("Bundle") }))
    : detail === "bots" ? (bots?.wallets ?? []).map((b) => ({ owner: b.owner, kind: b.kind === "sniper" ? tr("Sniper") : tr("Bot") })) : [];
  const explorerUrl = (o: string) => (chain === "solana" ? `https://solscan.io/account/${o}` : `${EXPLORER[chain] ?? "https://etherscan.io"}/address/${o}`);
  return (
    <div>
      <div className="mb-2 flex overflow-hidden rounded-lg border border-border text-[12px] font-semibold w-fit">
        {(["list", "bubbles"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`px-2.5 py-1 ${view === v ? "bg-foreground text-background" : "text-muted-foreground"}`}>{tr(v === "list" ? "List" : "Bubble map")}</button>
        ))}
      </div>
      {view === "bubbles" && <HoldersBubbles holders={rows} bundle={bundleSet} bots={botOf} related={related} chain="solana" explorerUrl={explorerUrl} />}
      {view === "list" && <>
      {total}
      {(bundle || bots) && <div className="mb-2 flex flex-wrap gap-2">
        {bundle && <button onClick={() => setDetail((d) => (d === "bundle" ? null : "bundle"))} aria-expanded={detail === "bundle"} className={`inline-flex items-center gap-1.5 rounded-lg bg-down/15 px-2.5 py-1 text-[13px] font-bold text-down ${detail === "bundle" ? "ring-1 ring-down/60" : ""}`}>{tr("Bundle {pct}%", { pct: bundle.pct.toFixed(1) })} · {bundle.wallets.length} {tr("wallets")}</button>}
        {bots && <button onClick={() => setDetail((d) => (d === "bots" ? null : "bots"))} aria-expanded={detail === "bots"} className={`inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-[13px] font-bold text-muted-foreground ${detail === "bots" ? "ring-1 ring-muted-foreground/50" : ""}`}>{tr("Bots {pct}%", { pct: bots.pct.toFixed(1) })} · {bots.wallets.length} {tr("wallets")}</button>}
      </div>}
      {detail && group.length > 0 && (
        <div className="mb-3 rounded-2xl border border-border bg-card p-3">
          <p className="text-[13px] text-muted-foreground">{detail === "bundle" ? tr("Wallets that bought in the very first blocks, together. Share of supply they still hold.") : tr("Probable bots: snipers buy within seconds of the market opening, bots trade at a machine-like rhythm. OM AI wallets are never counted. Estimate only.")}</p>
          {group.map((g) => { const h = byOwner.get(g.owner); return (
            <div key={g.owner} className="flex items-center gap-2 py-1.5 text-[14px]">
              <Link href={`/profile/${g.owner}`} className="min-w-0 flex-1 truncate font-semibold text-foreground">{h?.name ?? short(g.owner)}</Link>
              <span className="text-[12px] text-muted-foreground">{g.kind}</span>
              <span className="num w-16 text-right font-semibold text-foreground">{h ? `${h.pct.toFixed(2)}%` : "-"}</span>
              <a href={explorerUrl(g.owner)} target="_blank" rel="noopener noreferrer" aria-label={tr("Explorer")} className="text-muted-foreground hover:text-foreground"><ExternalLink className="size-3.5" /></a>
            </div>); })}
        </div>
      )}
      <p className="mb-1 text-xs text-muted-foreground">{tr(mint === AURA_MINT ? "Biggest Gamers, excluding pools and programs" : "Biggest holders, excluding pools and programs")}</p>
      {people.map((h) => (
        <Link key={h.owner} href={`/profile/${h.owner}`} className="flex items-center gap-3 py-2.5">
          {h.avatar
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={thumb(h.avatar, 40)} alt="" className="size-10 rounded-full object-cover" />
            : <span className="flex size-10 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">{h.rank}</span>}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-bold text-foreground">{h.name ?? short(h.owner)}{bundle?.wallets.includes(h.owner) && <span className="ml-2 rounded-md bg-down/15 px-1.5 py-0.5 text-[11px] font-semibold text-down">{tr("Bundle")}</span>}{botOf.has(h.owner) && <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{botOf.get(h.owner) === "sniper" ? tr("Sniper") : tr("Bot")}</span>}</p>
            <p className="num text-[13px] text-muted-foreground">{h.pct.toFixed(2)}% {tr("of supply")}</p>
          </div>
          <p className="num shrink-0 text-[16px] font-bold text-foreground">{p != null ? compact(h.amount * p, 2) : "-"}</p>
        </Link>
      ))}
      </>}
    </div>
  );
}

function TokenFeed({ symbol }: { symbol: string }) {
  const { tr } = useT();
  const ok = /^[A-Za-z][A-Za-z0-9]{1,15}$/.test(symbol);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  useEffect(() => {
    if (!ok) { setPosts([]); return; }
    fetch(`/api/posts?cashtag=${symbol.toUpperCase()}&limit=15`).then((r) => r.json()).then((j) => setPosts(j.posts ?? [])).catch(() => setPosts([]));
  }, [symbol, ok]);
  if (!posts) return <div className="flex justify-center py-10"><Mirage className="size-5 text-muted-foreground" /></div>;
  if (!posts.length) return (
    <div className="py-10 text-center">
      <p className="text-sm text-muted-foreground">{tr("No post about ${symbol} yet", { symbol: symbol.toUpperCase() })}</p>
      <Link href="/" className="mt-3 inline-block rounded-xl bg-muted px-4 py-2 text-sm font-semibold text-foreground">{tr("Be the first to post")}</Link>
    </div>
  );
  return <div className="-mx-4 divide-y divide-border">{posts.map((p) => <PostCard key={p.id} post={p} />)}</div>;
}

/** Supply estimé = valeur / prix (le prix et la capitalisation viennent du même pool). */
function supplyOf(value: number | null | undefined, price: number | null): string {
  if (!value || !price || price <= 0) return "-";
  const n = value / price;
  return Number.isFinite(n) ? compact(n, 2).replace(/^\$/, "") : "-";
}

function About({ t, info, chain, mint, isSol }: { t: TerminalToken; info: SwapToken | null; chain: string; mint: string; isSol: boolean }) {
  const { tr } = useT();
  const paired = usePairedStock(t.quote, t.chain);
  const items = useMemo(() => [
    [tr("Market cap"), compact(t.mcap, 2)], [tr("Volume 24h"), compact(t.volume24h, 2)], [tr("Liquidity"), compact(t.liquidity, 2)],
    [tr("Change 24h"), t.change24h != null ? `${t.change24h >= 0 ? "+" : "-"}${pct(t.change24h)}` : "-"],
    [tr("OM fee"), info ? (info.fee_bps > 0 ? `${info.fee_bps / 100}%` : tr("0% (OM token)")) : t.chain === "arc" ? (t.href ? `${0.5}%` : "-") : t.chain && t.chain !== "solana" ? "0.3%" : "-"],
    [tr("Circulating supply"), supplyOf(t.mcap, t.price)], [tr("Max supply"), supplyOf(t.fdv ?? t.mcap, t.price)],
    [tr("Pool created"), t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "-"],
  ], [t, info, tr]);
  return (
    <div>
      {/* Sécurité et alertes du token (avant dans la fiche « Important » sous le graphique) */}
      <div className="mb-3 rounded-2xl bg-muted/40 p-3">
        <Verified info={info} />
        {isSol && <div className="mt-3"><DevAlert mint={mint} bare /></div>}
        {mint !== SOL_MINT && <div className="mt-3"><p className="mb-2 text-[13px] font-semibold">{tr("Security")}</p><SecurityCard chain={chain} mint={mint} bare /></div>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {items.map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="num mt-1 text-[15px] font-bold text-foreground">{v}</p>
          </div>
        ))}
      </div>
      {t.dex && (
        <div className="mt-3 rounded-2xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">{tr("DexScreener profile")}</p>
          <p className="mt-1 text-[15px] font-bold text-foreground">{t.dex.paid ? tr("Paid") : tr("Not paid")}{t.dex.boost > 0 && <span className="ml-2 text-[13px] font-semibold text-muted-foreground">{tr("Boost")} {t.dex.boost}</span>}</p>
          {(t.dex.website || t.dex.socials.length > 0) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {t.dex.website && <a href={t.dex.website} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-border px-2.5 py-1 text-[12px] font-semibold text-muted-foreground hover:text-foreground">{tr("Website")}</a>}
              {t.dex.socials.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-border px-2.5 py-1 text-[12px] font-semibold capitalize text-muted-foreground hover:text-foreground">{s.type}</a>)}
            </div>
          )}
        </div>
      )}
      {/* Token en paire avec une action réelle : son nom et son logo */}
      {paired && (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-muted/40 p-3">
          <StockLogo s={paired} size={36} />
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{tr("Paired with")}</p>
            <p className="flex items-center gap-1.5 text-[15px] font-bold text-foreground"><span className="truncate">{paired.name}</span><span className="truncate font-semibold text-muted-foreground">{paired.symbol} · {paired.issuer}</span></p>
          </div>
        </div>
      )}
      <div className="mt-3 rounded-2xl bg-muted/40 p-3">
        <p className="text-xs text-muted-foreground">{tr("Contract address")}</p>
        <p className="mt-1 break-all font-mono text-[13px] text-foreground">{t.mint}</p>
      </div>
      <div className="mt-3 flex gap-2">
        {(() => {
          const base = isEvmChain(t.chain) ? EVM_CHAINS[t.chain].explorer : t.chain === "solana" ? "https://solscan.io" : EXTRA_EXPLORERS[t.chain ?? "solana"] ?? null;
          const label = isEvmChain(t.chain) ? `${EVM_CHAINS[t.chain].name} explorer` : t.chain === "solana" ? "Solscan" : "Explorer";
          return base ? <a href={`${base}/token/${t.mint}`} target="_blank" rel="noopener noreferrer" className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-muted/40 py-3 text-sm font-semibold text-muted-foreground hover:text-foreground">{label}<ExternalLink className="size-3.5" /></a> : null;
        })()}
        {info?.om_id && <Link href={`/launchpad/${info.om_id}`} className="flex flex-1 items-center justify-center gap-1 rounded-2xl bg-muted/40 py-3 text-sm font-semibold text-muted-foreground hover:text-foreground">{tr("OM token page")}</Link>}
      </div>
    </div>
  );
}

/** Petit menu du graphique : type (ligne ou bougies) et achats/ventes des utilisateurs d'OM */
function ChartMenu({ mode, onMode, trades, onTrades }: { mode: "line" | "candle"; onMode: (m: "line" | "candle") => void; trades?: boolean; onTrades?: () => void }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const row = (on: boolean) => `flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-semibold ${on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <span ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-label={tr("Chart settings")} aria-expanded={open}
        className={`flex items-center rounded-md px-2 py-1 ${open ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
        {mode === "line" ? <Activity className="size-4" /> : <CandlestickChart className="size-4" />}
        <span className="ml-0.5 text-[10px]">▾</span>
      </button>
      {open && (
        <span className="absolute right-0 top-full z-30 mt-1 flex w-52 flex-col rounded-xl border border-border bg-background p-1 shadow-lg">
          <button onClick={() => { onMode("line"); setOpen(false); }} className={row(mode === "line")}><Activity className="size-4" />{tr("Line chart")}</button>
          <button onClick={() => { onMode("candle"); setOpen(false); }} className={row(mode === "candle")}><CandlestickChart className="size-4" />{tr("Candlestick chart")}</button>
          {onTrades && mode === "line" && (
            <button onClick={() => { onTrades(); setOpen(false); }} className={row(!!trades)}><ArrowDownUp className="size-4" />{tr("OM buys and sells")}</button>
          )}
        </span>
      )}
    </span>
  );
}
