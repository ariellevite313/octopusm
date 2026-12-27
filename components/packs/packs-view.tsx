"use client";
import { useSafeBack } from "@/hooks/use-safe-back";

/**
 * Packs Omero : carrousel de packs (le fond prend la couleur du pack au centre), page du pack qui tourne en 360,
 * ouverture avec la carte gagnée, pack gratuit du jour (Missions) et cartes gagnées (My cards).
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Crown, Flame, Gem, Gift, PawPrint, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import type { PackEngine, PackMode } from "@/lib/pack-3d";
import { ODDS, PACKS, RARITY_COLOR, maxWin, rewardOf, type PackDef, type Rarity } from "@/lib/packs";
import { EARNING_LEVELS } from "@/lib/earning-levels";
import { Mirage } from "@/components/shared/mirage";

type Card = { id: string; pack: string; rarity: Rarity; reward: number; free: boolean; created_at: string };
type Data = { balance: number | null; freeAt: string | null; freeEligible: boolean; freeNeed: number; gifts?: { id: string; level: number; pack: string }[]; cards: Card[] };
type Result = { pack: PackDef; rarity: Rarity; reward: number };

const fmt = (n: number) => n.toLocaleString("en-US");
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));
const RARITY_ICON: Record<Rarity, LucideIcon> = { common: PawPrint, rare: Flame, epic: Gem, legendary: Crown };
const RARITY_LABEL: Record<Rarity, string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" };

function Coin({ className = "size-5" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span className={`om-coin shrink-0 ${className}`}><img src="/omero-coin-3d.png" alt="" className="size-full object-contain" /></span>;
}

/**
 * Le sachet en vraie 3D (lib/pack-3d, chargé à la demande). En attendant, ou sur un téléphone sans 3D, l'image du pack.
 */
function Pack3D({ mode, colors, index = 0, className = "", engine, onIndex, onTap, onCard, onTorn, onNo3d }: {
  mode: PackMode; colors: string[]; index?: number; className?: string; engine?: React.RefObject<PackEngine | null>;
  onIndex?: (i: number) => void; onTap?: (i: number) => void; onCard?: () => void; onTorn?: () => void; onNo3d?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"wait" | "ready" | "off">("wait");
  const cb = useRef({ onIndex, onTap, onCard, onTorn, onNo3d });
  cb.current = { onIndex, onTap, onCard, onTorn, onNo3d };
  const key = colors.join();
  useEffect(() => {
    let gone = false; let eng: PackEngine | null = null;
    const c = document.createElement("canvas");
    c.className = "absolute inset-0 size-full"; c.style.touchAction = mode === "rail" ? "pan-y" : "none";
    box.current?.appendChild(c);
    import("@/lib/pack-3d").then((m) => (gone ? null : m.createPacks(c, {
      mode, colors: key.split(","), index, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      onIndex: (i) => cb.current.onIndex?.(i), onTap: (i) => cb.current.onTap?.(i), onCard: () => cb.current.onCard?.(), onTorn: () => cb.current.onTorn?.(),
      onReady: () => { if (!gone) setState("ready"); },
    }))).then((e) => { if (!e) return; if (gone) { e.destroy(); return; } eng = e; if (engine) engine.current = e; })
      .catch(() => { if (!gone) { c.remove(); setState("off"); cb.current.onNo3d?.(); } });
    return () => { gone = true; eng?.destroy(); if (engine) engine.current = null; c.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, key]);
  return (
    <div ref={box} className={`relative select-none ${className}`}>
      {state === "off" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/packs/3d/${colors[Math.min(index, colors.length - 1)]}.webp`} alt="" onClick={() => cb.current.onTap?.(index)} className="absolute inset-0 m-auto h-[88%] w-auto" />
      )}
      {state === "wait" && mode !== "open" && <div className="absolute inset-0 flex items-center justify-center"><Mirage className="size-6 text-white/60" /></div>}
    </div>
  );
}

const COLORS = PACKS.map((p) => p.color);

export function PacksView() {
  const { tr } = useT();
  const back = useSafeBack();
  const { isAuthenticated } = useAuth();
  const [tab, setTab] = useState<"explore" | "missions" | "cards">("explore");
  // Lien de la notification : /packs?tab=missions
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "missions") setTab("missions"); }, []);
  const [data, setData] = useState<Data | null>(null);
  const [idx, setIdx] = useState(0);
  const [detail, setDetail] = useState<PackDef | null>(null);
  const [opening, setOpening] = useState<{ pack: PackDef; won: Result | null } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [view, setView] = useState<Result | null>(null);
  const rail = useRef<PackEngine | null>(null);

  const load = useCallback(() => fetch("/api/packs", { cache: "no-store" }).then((r) => r.json()).then(setData).catch(() => {}), []);
  useEffect(() => { void load(); }, [load, isAuthenticated]);

  const pack = PACKS[idx];
  const needAuth = () => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return true; } return false; };

  async function open(p: PackDef, free = false, gift?: string) {
    if (needAuth()) return;
    setDetail(null);
    setOpening({ pack: p, won: null });
    const r = await fetch("/api/packs/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(gift ? { gift } : { pack: p.id, free }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (!r?.ok) { setOpening(null); toast.error(tr(j?.error ?? "Something went wrong")); return; }
    // Le gain est déjà enregistré : la personne déchire le sachet quand elle veut
    setOpening({ pack: p, won: { pack: p, rarity: j.rarity, reward: j.reward } });
    setData((d) => (d ? { ...d, balance: j.balance, freeAt: free ? new Date(Date.now() + 86_400_000).toISOString() : d.freeAt } : d));
    void load();
  }

  const balance = data?.balance;
  const canPay = (p: PackDef) => balance != null && balance >= p.price;

  return (
    <div className="dark relative mx-auto min-h-[calc(100vh-4rem)] max-w-xl overflow-hidden bg-[#0b0b11] text-foreground sm:rounded-3xl">
      {/* Fond nuit : la couleur du pack au centre monte du bas de l'écran */}
      {tab === "explore" && (
        PACKS.map((p, i) => <div key={p.id} aria-hidden className="pointer-events-none absolute inset-0 transition-opacity duration-700"
          style={{ opacity: i === idx ? 1 : 0, background: `radial-gradient(60% 34% at 50% 34%, ${p.glow}40 0%, transparent 100%), linear-gradient(180deg, transparent 38%, ${p.glow}59 100%)` }} />)
      )}

      <div className="relative">
        <div className="flex items-center gap-3 px-4 pt-3">
          <button onClick={back} aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full bg-muted/60"><ArrowLeft className="size-5" /></button>
          <h1 className="flex-1 text-[18px] font-bold">{tr("Omero Packs")}</h1>
          {balance != null && <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-3 py-1.5 text-[14px] font-bold"><Coin className="size-4" /><span className="num">{fmt(balance)}</span></span>}
        </div>
        <div className="mt-2 flex gap-6 border-b border-border px-4">
          {([["explore", tr("Explore")], ["missions", tr("Missions")], ["cards", tr("My cards")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`relative py-3 text-[15px] font-semibold ${tab === k ? "text-foreground" : "text-muted-foreground"}`}>
              {l}{k === "missions" && !!data?.gifts?.length && <span className="num ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-[12px] font-bold text-black">{data.gifts.length}</span>}{tab === k && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-foreground" />}
            </button>
          ))}
        </div>

        {tab === "explore" && (
          <div className="pb-32">
            <Pack3D mode="rail" colors={COLORS} index={idx} engine={rail} onIndex={setIdx} onTap={(i) => setDetail(PACKS[i])} className="mt-3 h-[clamp(250px,calc(100dvh-505px),470px)] w-full" />
            <div className="mt-1 flex justify-center gap-1.5">
              {PACKS.map((p, i) => <button key={p.id} aria-label={tr(p.name)} onClick={() => rail.current?.go(i)} className="flex h-6 items-center"><span className={`block h-[3px] rounded-full transition-all duration-300 ${i === idx ? "w-7 bg-white" : "w-3 bg-white/30"}`} /></button>)}
            </div>
            <div className="mt-2 flex flex-col items-center px-4 text-center">
              <p className="text-[17px] font-semibold">{tr(pack.name)}</p>
              <p className="mt-1 flex items-center gap-2 text-[34px] font-extrabold leading-none tracking-tight"><Coin className="size-8" /><span className="num">{fmt(pack.price)}</span></p>
              <span className="mt-3 rounded-full bg-muted/70 px-3 py-1 text-[13px] text-muted-foreground">{tr("Win up to")} <b className="text-foreground">{short(maxWin(pack))}</b> Omero</span>
              <button onClick={() => (canPay(pack) || !isAuthenticated ? open(pack) : setDetail(pack))}
                className="mt-6 h-14 w-full rounded-2xl bg-foreground text-[17px] font-bold text-background">
                {isAuthenticated && !canPay(pack) ? tr("Not enough Omero") : tr("Open pack")}
              </button>
              <button onClick={() => setDetail(pack)} className="mt-3 text-[14px] font-semibold text-muted-foreground hover:text-foreground">{tr("See odds")}</button>
            </div>
          </div>
        )}

        {tab === "missions" && (
          <div className="space-y-3 p-4 pb-32">
            {/* Packs gagnés automatiquement en montant de niveau */}
            {data?.gifts?.map((g) => { const p = PACKS.find((x) => x.id === g.pack) ?? PACKS[0]; return (
              <div key={g.id} className="flex items-center gap-4 rounded-3xl border border-white/15 p-4" style={{ background: `linear-gradient(120deg, ${p.glow}66, transparent 75%)` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/packs/3d/${p.color}.webp`} alt="" className="h-24 w-auto" />
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-bold">{tr("You won a {name}", { name: tr(p.name) })}</p>
                  <p className="mt-0.5 text-[14px] text-muted-foreground">{tr("Level reached: {name}", { name: EARNING_LEVELS[g.level]?.name ?? "" })}</p>
                  <button onClick={() => open(p, false, g.id)} className="mt-3 h-10 rounded-xl bg-foreground px-5 text-[14px] font-bold text-background">{tr("Open pack")}</button>
                </div>
              </div>
            ); })}
            <div className="flex items-center gap-4 rounded-3xl border border-border bg-card p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/packs/3d/green.webp" alt="" className="h-24 w-auto" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[16px] font-bold"><Gift className="size-4" />{tr("Daily free pack")}</p>
                <p className="mt-0.5 text-[14px] text-muted-foreground">{tr("One free Starter Pack every 24 hours.")}</p>
                {!isAuthenticated ? (
                  <button onClick={needAuth} className="mt-3 h-10 rounded-xl bg-foreground px-5 text-[14px] font-bold text-background">{tr("Connect wallet")}</button>
                ) : !data?.freeEligible ? (
                  <p className="mt-3 text-[13px] font-semibold text-muted-foreground">{tr("Earn {n} Omero to unlock", { n: fmt(data?.freeNeed ?? 10000) })}</p>
                ) : data.freeAt ? (
                  <p className="mt-3 text-[13px] font-semibold text-muted-foreground">{tr("Next free pack at {t}", { t: new Date(data.freeAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}</p>
                ) : (
                  <button onClick={() => open(PACKS[0], true)} className="mt-3 h-10 rounded-xl bg-foreground px-5 text-[14px] font-bold text-background">{tr("Open for free")}</button>
                )}
              </div>
            </div>
            <Link href="/levels" className="block px-1 text-[14px] text-muted-foreground hover:text-foreground">{tr("Each level you reach gives you a pack drawn at random, automatically.")}</Link>
          </div>
        )}

        {tab === "cards" && (
          <div className="p-4 pb-32">
            {!isAuthenticated ? <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("Connect your wallet to see your cards.")}</p>
              : !data ? <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>
              : data.cards.length === 0 ? <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("Open a pack to get your first card.")}</p>
              : (
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {data.cards.map((c) => { const p = PACKS.find((x) => x.id === c.pack) ?? PACKS[0]; return (
                    <button key={c.id} onClick={() => setView({ pack: p, rarity: c.rarity, reward: c.reward })}><CardImage rarity={c.rarity} pack={p} /></button>
                  ); })}
                </div>
              )}
          </div>
        )}
      </div>

      {detail && <PackDetail pack={detail} balance={balance ?? null} authed={isAuthenticated} onClose={() => setDetail(null)} onOpen={() => open(detail)} />}
      {opening && <Opening pack={opening.pack} won={opening.won} onDone={(w) => { setResult(w); setOpening(null); }} />}
      {view && <Reveal r={view} won={false} onClose={() => setView(null)} onAgain={() => {}} canAgain={false} />}
      {result && <Reveal r={result} won onClose={() => setResult(null)} onAgain={() => { const p = result.pack; setResult(null); void open(p); }} canAgain={canPay(result.pack)} />}
    </div>
  );
}

function PackDetail({ pack, balance, authed, onClose, onOpen }: { pack: PackDef; balance: number | null; authed: boolean; onClose: () => void; onOpen: () => void }) {
  const { tr } = useT();
  const enough = balance != null && balance >= pack.price;
  return (
    <div className="dark fixed inset-0 z-[70] overflow-y-auto bg-black text-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div aria-hidden className="pointer-events-none fixed inset-0" style={{ background: `radial-gradient(70% 34% at 50% 27%, ${pack.glow}66 0%, transparent 100%), linear-gradient(180deg, ${pack.glow}66 0%, #000 62%)` }} />
      <div className="relative mx-auto max-w-xl px-4 pb-10">
        <button onClick={onClose} aria-label={tr("Close")} className="sticky top-3 z-10 mt-3 flex size-10 items-center justify-center rounded-full bg-white/10 backdrop-blur"><X className="size-6" /></button>
        <Pack3D mode="solo" colors={[pack.color]} className="mx-auto -mt-6 h-[min(50vh,440px)] w-full" />
        <div className="mt-1 text-center">
          <p className="text-[20px] font-bold">{tr(pack.name)}</p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[16px] font-semibold"><Coin className="size-5" /><span className="num">{fmt(pack.price)}</span></p>
          <p className="mt-1 text-[13px] text-muted-foreground">{tr("Win up to")} <b className="text-foreground">{short(maxWin(pack))}</b> Omero</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          {[...ODDS].reverse().map((o) => { const Icon = RARITY_ICON[o.rarity]; return (
            <div key={o.rarity} className="rounded-2xl bg-white/[0.09] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[15px] font-bold"><Icon className="size-[18px]" strokeWidth={2.2} style={{ color: RARITY_COLOR[o.rarity] }} />{+(o.chance * 100).toFixed(1)}%</span>
                <span className="rounded-md px-1.5 py-0.5 text-[11px] font-bold" style={{ color: RARITY_COLOR[o.rarity], background: `${RARITY_COLOR[o.rarity]}22` }}>{tr(RARITY_LABEL[o.rarity])}</span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-[13px] text-muted-foreground"><Coin className="size-3.5" />{fmt(rewardOf(pack, o.rarity))} Omero</p>
            </div>
          ); })}
        </div>
        <p className="mt-6 text-[16px] font-bold">{tr("What's inside")}</p>
        <p className="mt-1 text-[14px] text-muted-foreground">{tr("One Omero card. Its rarity decides how much Omero you win, added to your balance right away.")}</p>
        <div className="-mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[...ODDS].reverse().map((o) => <div key={o.rarity} className="w-[40%] max-w-[170px] shrink-0"><CardImage rarity={o.rarity} pack={pack} /></div>)}
        </div>
        <button onClick={onOpen} disabled={authed && !enough}
          className="sticky bottom-4 mt-6 h-14 w-full rounded-2xl bg-foreground text-[17px] font-bold text-background disabled:opacity-50">
          {authed && !enough ? tr("Not enough Omero") : tr("Open for {n} Omero", { n: fmt(pack.price) })}
        </button>
      </div>
    </div>
  );
}

/** Ouverture : le sachet tourne, on le déchire au doigt (ou d'un appui), la carte sort dans la lumière. */
function Opening({ pack, won, onDone }: { pack: PackDef; won: Result | null; onDone: (w: Result) => void }) {
  const { tr } = useT();
  const eng = useRef<PackEngine | null>(null);
  const [torn, setTorn] = useState(false);
  const [no3d, setNo3d] = useState(false);
  useEffect(() => {
    if (!won) return;
    void import("@/lib/card-3d").then((m) => m.preloadCard(won.pack.color, won.rarity)).catch(() => {});
    if (no3d) { const t = setTimeout(() => onDone(won), 700); return () => clearTimeout(t); }
    // Le moteur 3D peut finir de charger après la réponse du serveur
    const t = setInterval(() => { if (eng.current) { eng.current.arm(RARITY_COLOR[won.rarity]); clearInterval(t); } }, 60);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, no3d]);
  return (
    <div className="dark fixed inset-0 z-[80] bg-black text-foreground" style={{ backgroundImage: `radial-gradient(75% 46% at 50% 46%, ${pack.glow}80 0%, #050507 100%)` }}>
      <Pack3D mode="open" colors={[pack.color]} engine={eng} className="h-full w-full" onTorn={() => setTorn(true)} onNo3d={() => setNo3d(true)} onCard={() => won && onDone(won)} />
      <p className={`pointer-events-none absolute inset-x-0 bottom-[12%] px-6 text-center text-[17px] font-bold transition-opacity duration-300 ${won && !torn && !no3d ? "opacity-100" : "opacity-0"}`}>{tr("Swipe across the pack to tear it open")}</p>
    </div>
  );
}

/** Carte en relief, image faite avec le modèle 3D (grilles et aperçus) */
function CardImage({ rarity, pack }: { rarity: Rarity; pack: PackDef }) {
  const { tr } = useT();
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/packs/3d/c-${pack.color}-${rarity}.webp`} alt={`${tr(pack.name)}, ${tr(RARITY_LABEL[rarity])}`} width={419} height={483} loading="lazy" draggable={false} className="block h-auto w-full" />;
}

/** Carte en vraie 3D (lib/card-3d) : on la tourne au doigt. L'image prend le relais si le téléphone n'a pas de 3D. */
function Card3D({ rarity, pack, className = "" }: { rarity: Rarity; pack: PackDef; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"wait" | "ready" | "off">("wait");
  useEffect(() => {
    let gone = false; let end: (() => void) | null = null;
    const c = document.createElement("canvas");
    c.className = "absolute inset-0 size-full"; c.style.touchAction = "none";
    box.current?.appendChild(c);
    import("@/lib/card-3d").then((m) => (gone ? null : m.createCard(c, { color: pack.color, rarity, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, onReady: () => { if (!gone) setState("ready"); } })))
      .then((f) => { if (gone) f?.(); else end = f; }).catch(() => { if (!gone) { c.remove(); setState("off"); } });
    return () => { gone = true; end?.(); c.remove(); };
  }, [pack.color, rarity]);
  return (
    <div ref={box} className={`relative select-none ${className}`}>
      {state === "off" && <div className="absolute inset-0 m-auto flex h-full w-[74%] max-w-[330px] items-center"><CardImage rarity={rarity} pack={pack} /></div>}
      {state === "wait" && <div className="absolute inset-0 flex items-center justify-center"><Mirage className="size-6 text-white/60" /></div>}
    </div>
  );
}

/** La carte gagnée (ou une carte de la collection) en grand, en 3D. */
function Reveal({ r, won, onClose, onAgain, canAgain }: { r: Result; won: boolean; onClose: () => void; onAgain: () => void; canAgain: boolean }) {
  const { tr } = useT();
  const Icon = RARITY_ICON[r.rarity];
  return (
    <div className="dark fixed inset-0 z-[85] flex flex-col items-center justify-center bg-black px-6 pb-6 text-foreground" style={{ backgroundImage: `radial-gradient(80% 50% at 50% 40%, ${RARITY_COLOR[r.rarity]}55 0%, #050507 100%)` }}>
      <Card3D rarity={r.rarity} pack={r.pack} className="-mx-6 h-[min(62dvh,580px)] w-screen max-w-xl" />
      <p className="pk-in mt-2 flex items-center gap-2 text-[15px] font-semibold" style={{ color: RARITY_COLOR[r.rarity] }}><Icon className="size-[18px]" />{tr(RARITY_LABEL[r.rarity])}<span className="text-muted-foreground">{tr(r.pack.name)}</span></p>
      <p className="pk-in mt-1.5 text-center text-[22px] font-extrabold">{won ? tr("You won {n} Omero", { n: fmt(r.reward) }) : `+${fmt(r.reward)} Omero`}</p>
      <div className="pk-in mt-6 flex w-full max-w-sm gap-3">
        <button onClick={onClose} className="h-12 flex-1 rounded-2xl border border-border text-[15px] font-bold">{won ? tr("Done") : tr("Close")}</button>
        {won && canAgain && <button onClick={onAgain} className="h-12 flex-1 rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Open another")}</button>}
      </div>
      <style>{`.pk-in{animation:pk-in .5s ${won ? "1.1s" : ".2s"} both}@keyframes pk-in{from{opacity:0;transform:translateY(12px)}}@media(prefers-reduced-motion:reduce){.pk-in{animation:none}}`}</style>
    </div>
  );
}
