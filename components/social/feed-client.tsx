"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Hash, Plus, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import type { FeedPost } from "@/lib/social/posts";
import { PostCard } from "./post-card";
import { CreateMenu } from "./create-menu";
import { WhoToFollowInline } from "./feed-right-rail";
import { PromoStories } from "./promo-stories";
import { StatusRow } from "./status-row";
import { Mirage } from "@/components/shared/mirage";

/** Onglets : Pour toi, Suivis, puis une par squad rejointe (« squad:<id> ») */
type Tab = string;
type MySquad = { id: string; name: string; logo: string | null; kind?: "token" | "hackathon" };
const tabQuery = (t: Tab) => (t.startsWith("tsquad:") ? `tab=squad&tsquad=${t.slice(7)}` : t.startsWith("squad:") ? `tab=squad&squad=${t.slice(6)}` : `tab=${t}`);
const isSquadTab = (t: Tab) => t.startsWith("squad:") || t.startsWith("tsquad:");

export function FeedClient() {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [tab, setTab] = useState<Tab>("foryou");
  // Squads du hackathon rejointes (équipe ou vote) : un onglet chacune, comme les communautés sur X
  const [squads, setSquads] = useState<MySquad[]>([]);
  useEffect(() => {
    if (!isAuthenticated) { setSquads([]); return; }
    fetch("/api/hackathon/my-squads", { cache: "no-store" }).then((r) => r.json()).then((j) => setSquads(j.squads ?? [])).catch(() => {});
  }, [isAuthenticated]);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const tag = (useSearchParams().get("tag") ?? "").toLowerCase();
  const cashRaw = (useSearchParams().get("cashtag") ?? "").toUpperCase();
  const cashtag = /^[A-Z][A-Z0-9]{1,15}$/.test(cashRaw) ? cashRaw : "";
  const tq = tag ? `&tag=${encodeURIComponent(tag)}` : cashtag ? `&cashtag=${cashtag}` : "";
  const filtered = !!(tag || cashtag);
  // Bulle « nouveaux posts » : vérifiée toutes les 30 s depuis le post le plus récent affiché
  const since = useRef<string | null>(null);
  const [fresh, setFresh] = useState<{ count: number; avatars: { avatar: string | null; name: string | null }[] }>({ count: 0, avatars: [] });

  // Une citation publiée depuis un post s'ajoute en haut du fil « Pour toi »
  useEffect(() => {
    const on = (e: Event) => { const p = (e as CustomEvent<FeedPost>).detail; if (p && tab === "foryou") setPosts((l) => [p, ...l]); };
    window.addEventListener("feed-post-created", on);
    return () => window.removeEventListener("feed-post-created", on);
  }, [tab]);

  const load = useCallback(async (t: Tab) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/posts?${tabQuery(t)}&limit=10${tq}`, { cache: "no-store" });
      const j = await r.json();
      const list = (j.posts ?? []) as FeedPost[];
      setPosts(list);
      setNext(j.next ?? null);
      since.current = list.reduce((m, p) => (p.created_at > m ? p.created_at : m), new Date(Date.now() - 60_000).toISOString());
      setFresh({ count: 0, avatars: [] });
    } catch { setPosts([]); setNext(null); }
    setLoading(false);
  }, [tq]);

  useEffect(() => {
    if (filtered || isSquadTab(tab)) return;
    const check = () => {
      if (document.hidden || !since.current) return;
      fetch(`/api/posts/new?tab=${tab}&since=${encodeURIComponent(since.current)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setFresh({ count: j.count ?? 0, avatars: j.avatars ?? [] })).catch(() => {});
    };
    const id = setInterval(check, 20_000);
    return () => clearInterval(id);
  }, [tab, filtered]);

  function showFresh() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    load(tab);
  }

  useEffect(() => { load(tab); }, [tab, load, isAuthenticated]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);

  async function loadMore() {
    if (!next || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setMore(true);
    try {
      const r = await fetch(`/api/posts?${tabQuery(tab)}&limit=10${tq}&before=${encodeURIComponent(next)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      setPosts((l) => { const seen = new Set(l.map((x) => x.feed_key ?? x.id)); return [...l, ...((j.posts ?? []) as FeedPost[]).filter((x) => !seen.has(x.feed_key ?? x.id))]; });
      setNext(j.next ?? null);
    } catch { /* réseau : on réessaiera au prochain passage près du bas */ }
    finally {
      setMore(false);
      loadingMoreRef.current = false;
    }
  }

  // Charge la page suivante dès que le bas du fil approche de l'écran (marge de 600 px)
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !next) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMoreRef.current();
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [next, loading]);

  // Glisser à gauche ou à droite sur le fil : onglet suivant ou précédent (comme sur X). Sur « Pour toi », glisser vers la droite ouvre le menu.
  const tabKeys = ["foryou", "following", ...squads.map((q) => `${q.kind === "token" ? "tsquad" : "squad"}:${q.id}`)];
  const tabBar = useRef<HTMLDivElement>(null);
  const sw = useRef<{ x: number; y: number; dir: 0 | 1 | -1 } | null>(null);
  const [dx, setDxState] = useState(0);
  const dxRef = useRef(0);
  const setDx = (v: number) => { dxRef.current = v; setDxState(v); };
  const [slide, setSlide] = useState<"" | "out-l" | "out-r" | "in-l" | "in-r">("");
  const go = useCallback((k: Tab, dir: 1 | -1) => {
    setSlide(dir > 0 ? "out-l" : "out-r");
    setTimeout(() => {
      setTab(k); setDx(0); window.scrollTo({ top: 0 });
      setSlide(dir > 0 ? "in-r" : "in-l");
      requestAnimationFrame(() => requestAnimationFrame(() => setSlide("")));
    }, 140);
  }, []);
  useEffect(() => {
    // L'onglet actif reste visible dans la barre
    tabBar.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(tab)}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [tab]);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.target as HTMLElement;
    // Les zones qui défilent déjà de côté (stories, carrousels, graphiques) gardent leur geste
    if (t.closest(".overflow-x-auto, [data-hscroll], canvas, input, textarea, video")) { sw.current = null; return; }
    sw.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dir: 0 };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const g = sw.current; if (!g) return;
    const mx = e.touches[0].clientX - g.x, my = e.touches[0].clientY - g.y;
    if (g.dir === 0) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { sw.current = null; return; }
      if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) g.dir = mx < 0 ? 1 : -1;
      else return;
    }
    const i = tabKeys.indexOf(tab);
    const edge = (g.dir === 1 && i === tabKeys.length - 1) || (g.dir === -1 && i === 0);
    setDx(edge ? mx * 0.25 : mx);
  };
  const onTouchEnd = () => {
    const g = sw.current; sw.current = null;
    if (!g || g.dir === 0) { setDx(0); return; }
    const i = tabKeys.indexOf(tab);
    const d = dxRef.current;
    const far = Math.abs(d) > Math.min(110, window.innerWidth * 0.25);
    if (far && g.dir === 1 && i < tabKeys.length - 1) { go(tabKeys[i + 1], 1); return; }
    if (far && g.dir === -1 && i > 0) { go(tabKeys[i - 1], -1); return; }
    if (g.dir === -1 && i === 0 && d > 70) window.dispatchEvent(new CustomEvent("open-main-menu"));
    setDx(0);
  };
  const shift = slide === "out-l" ? "-100%" : slide === "out-r" ? "100%" : slide === "in-r" ? "40%" : slide === "in-l" ? "-40%" : `${dx}px`;

  return (
    <div className="mx-auto max-w-xl overflow-x-clip pb-40">
      {/* Onglets façon Threads : deux moitiés, le trait sous l'onglet actif sur toute sa moitié */}
      <div className="sticky top-16 z-10 border-b border-border bg-background/95 backdrop-blur lg:top-0">
        <div ref={tabBar} className="flex touch-pan-x overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {[["foryou", tr("For you"), null] as const, ["following", tr("Following"), null] as const, ...squads.map((q) => [`${q.kind === "token" ? "tsquad" : "squad"}:${q.id}`, q.name, q] as const)].map(([k, label, q]) => (
          <button
            key={k}
            data-tab={k}
            onClick={() => setTab(k)}
            className={`relative flex min-w-max flex-1 items-center justify-center gap-1.5 px-4 py-3.5 text-[16px] font-semibold transition-colors ${tab === k ? "text-foreground" : "text-muted-foreground"}`}
          >
            {q && (q.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={q.logo} alt="" className="size-5 rounded-[6px] object-cover" />
              : null)}
            <span className={q ? "font-squad text-[14px] uppercase tracking-normal" : ""}>{label}</span>
            {tab === k && <span aria-hidden className="absolute inset-x-0 bottom-0 h-[1.5px] bg-foreground" />}
          </button>
        ))}
        {/* « + » au bout des onglets, comme les communautés sur X : voir et rejoindre des squads */}
        <Link href="/squads" aria-label={tr("Squads")} className="sticky right-0 flex shrink-0 items-center bg-background/95 px-4 text-muted-foreground hover:text-foreground">
          <Plus className="size-5" strokeWidth={2} />
        </Link>
        </div>
        {fresh.count > 0 && (
          <button
            onClick={showFresh}
            aria-label={tr("New posts")}
            className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+64px)] z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#1d9bf0] py-1 pl-2.5 pr-1 text-sm font-bold text-white shadow-[0_6px_20px_rgba(29,155,240,.45)] animate-in fade-in slide-in-from-top-2 lg:absolute lg:top-full lg:mt-3"
          >
            <ArrowUp className="size-4" strokeWidth={2.6} />
            <span className="flex">
              {fresh.avatars.map((a, i) => a.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={a.avatar} alt="" className={`size-7 rounded-full border-2 border-[#1d9bf0] object-cover ${i ? "-ml-2" : ""}`} />
              ) : (
                <span key={i} className={`flex size-7 items-center justify-center rounded-full border-2 border-[#1d9bf0] bg-muted text-[10px] text-foreground ${i ? "-ml-2" : ""}`}>{a.name?.[0]?.toUpperCase() ?? "?"}</span>
              ))}
            </span>
          </button>
        )}
      </div>

      <div className="min-h-[70vh]" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
        style={{ transform: shift === "0px" ? undefined : `translateX(${shift})`, opacity: slide.startsWith("out") || slide.startsWith("in") ? 0 : 1, transition: dx && !slide ? "none" : "transform 160ms ease-out, opacity 160ms ease-out", touchAction: "pan-y" }}>
      {filtered && (
        <div className="flex items-center gap-2 px-4 pt-4">
          <span className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">{tag ? <><Hash className="size-4" />{tag}</> : `$${cashtag}`}</span>
          <Link href="/" aria-label={tr("Close")} className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-4" /></Link>
        </div>
      )}

      {tab === "foryou" && !filtered && <PromoStories />}
      {(tab === "foryou" || tab === "following") && !filtered && <StatusRow />}
      {isSquadTab(tab) && (
        <Link href={tab.startsWith("tsquad:") ? `/squads/${tab.slice(7)}` : `/hackathon/squad/${tab.slice(6)}`} className="flex items-center justify-between border-b border-border px-4 py-3 text-[15px] font-semibold">
          {tr("Open the squad page")}<span aria-hidden className="text-muted-foreground">›</span>
        </Link>
      )}

      {loading ? (
        <div className="space-y-4 p-4">{[0, 1].map((i) => <div key={i} className="h-64 animate-pulse rounded-3xl bg-muted/30" />)}</div>
      ) : posts.length === 0 ? (
        <p className="px-6 py-20 text-center text-sm text-muted-foreground">
          {tab === "following"
            ? tr(isAuthenticated ? "Follow people to see their posts here." : "Connect your wallet to see the people you follow.")
            : tr("No posts yet. Be the first to post.")}
        </p>
      ) : (
        <div className="divide-y divide-border">
          {posts.map((p, i) => (
            <div key={p.feed_key ?? p.id}>
              <PostCard post={p} onRemoved={(id) => setPosts((l) => l.filter((x) => x.id !== id))} />
              {i === 2 && tab === "foryou" && !filtered && <WhoToFollowInline />}
            </div>
          ))}
        </div>
      )}

      {/* Défilement continu : la suite se charge toute seule en approchant du bas, sans bouton */}
      {next && !loading && (
        <div ref={sentinelRef} className="flex justify-center py-6" aria-hidden={!more}>
          {more && <Mirage className="size-5 text-muted-foreground" />}
        </div>
      )}

      </div>

      <CreateMenu onPosted={(p) => tab === "foryou" && setPosts((l) => [p, ...l])} />
    </div>
  );
}
