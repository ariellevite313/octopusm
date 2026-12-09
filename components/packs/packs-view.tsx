"use client";

/**
 * Packs Omero : carrousel de packs (le fond prend la couleur du pack au centre), page du pack qui tourne en 360,
 * ouverture avec la carte gagnée, pack gratuit du jour (Missions) et cartes gagnées (My cards).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gift, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { ODDS, PACKS, RARITY_COLOR, maxWin, rewardOf, type PackDef, type Rarity } from "@/lib/packs";
import { Mirage } from "@/components/shared/mirage";

type Card = { id: string; pack: string; rarity: Rarity; reward: number; free: boolean; created_at: string };
type Data = { balance: number | null; freeAt: string | null; freeEligible: boolean; freeNeed: number; cards: Card[] };
type Result = { pack: PackDef; rarity: Rarity; reward: number };

const fmt = (n: number) => n.toLocaleString("en-US");
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));
const RARITY_LABEL: Record<Rarity, string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" };

function Coin({ className = "size-5" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/omero-coin-3d.png" alt="" className={`${className} shrink-0 rounded-full object-cover`} />;
}

/** Pack qui tourne sur lui-même (36 images d'un tour), qu'on peut aussi faire tourner au doigt. */
/**
 * Le sachet en 3D : l'image nette du pack qui se balance doucement (on peut l'incliner au doigt).
 * Remplace l'ancienne rotation 360 image par image, dont certaines images étaient abîmées.
 */
function Spin({ pack, speed = 1, className = "" }: { pack: PackDef; speed?: number; className?: string }) {
  const el = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; a: number } | null>(null);
  const angle = useRef(0);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const s = (t - t0) / 1000;
      if (!drag.current) angle.current = Math.sin(s * 1.1 * speedRef.current) * (speedRef.current > 1 ? 10 : 22);
      const tilt = Math.cos(s * 0.9) * 4;
      if (el.current) el.current.style.transform = `rotateY(${angle.current}deg) rotateX(${tilt}deg)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className={`touch-none select-none [perspective:900px] ${className}`}
      onPointerDown={(e) => { drag.current = { x: e.clientX, a: angle.current }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (drag.current) angle.current = Math.max(-40, Math.min(40, drag.current.a + (e.clientX - drag.current.x) / 3)); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={el} src={`/packs/${pack.color}.webp`} alt="" draggable={false} className="block w-full will-change-transform" />
    </div>
  );
}

export function PacksView() {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [tab, setTab] = useState<"explore" | "missions" | "cards">("explore");
  const [data, setData] = useState<Data | null>(null);
  const [idx, setIdx] = useState(0);
  const [detail, setDetail] = useState<PackDef | null>(null);
  const [opening, setOpening] = useState<{ pack: PackDef; free: boolean } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  const load = useCallback(() => fetch("/api/packs", { cache: "no-store" }).then((r) => r.json()).then(setData).catch(() => {}), []);
  useEffect(() => { void load(); }, [load, isAuthenticated]);

  // Carrousel : chaque pack se penche et rétrécit selon sa distance au centre
  const layout = useCallback(() => {
    const r = rail.current;
    if (!r) return;
    const mid = r.scrollLeft + r.clientWidth / 2;
    let best = 0; let bestD = Infinity;
    items.current.forEach((el, i) => {
      if (!el) return;
      const c = el.offsetLeft + el.offsetWidth / 2;
      const d = (c - mid) / el.offsetWidth; // -1 … 1 pour les voisins
      const a = Math.max(-1.4, Math.min(1.4, d));
      el.style.transform = `perspective(900px) rotateY(${-a * 28}deg) scale(${1 - Math.min(Math.abs(a), 1) * 0.22})`;
      el.style.opacity = String(1 - Math.min(Math.abs(a), 1.2) * 0.35);
      if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
    });
    setIdx(best);
  }, []);
  useEffect(() => { layout(); }, [layout, tab]);

  const pack = PACKS[idx];
  const needAuth = () => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return true; } return false; };

  async function open(p: PackDef, free = false) {
    if (needAuth()) return;
    setDetail(null);
    setOpening({ pack: p, free });
    const started = Date.now();
    const r = await fetch("/api/packs/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pack: p.id, free }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    // L'animation d'ouverture dure au moins 2,2 s
    await new Promise((res) => setTimeout(res, Math.max(0, 2200 - (Date.now() - started))));
    setOpening(null);
    if (!r?.ok) { toast.error(tr(j?.error ?? "Something went wrong")); return; }
    setResult({ pack: p, rarity: j.rarity, reward: j.reward });
    setData((d) => (d ? { ...d, balance: j.balance, freeAt: free ? new Date(Date.now() + 86_400_000).toISOString() : d.freeAt } : d));
    void load();
  }

  const balance = data?.balance;
  const canPay = (p: PackDef) => balance != null && balance >= p.price;

  return (
    <div className="relative mx-auto min-h-[calc(100vh-4rem)] max-w-xl overflow-hidden">
      {/* Fond : la couleur du pack au centre, en mode jour comme en mode nuit */}
      {tab === "explore" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 transition-[background] duration-500"
          style={{ background: `radial-gradient(120% 70% at 50% 28%, ${pack.hex}59 0%, ${pack.hex}1f 45%, transparent 75%)` }} />
      )}

      <div className="relative">
        <div className="flex items-center gap-3 px-4 pt-3">
          <button onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} aria-label={tr("Back")} className="flex size-9 items-center justify-center rounded-full bg-muted/60"><ArrowLeft className="size-5" /></button>
          <h1 className="flex-1 text-[18px] font-bold">{tr("Omero Packs")}</h1>
          {balance != null && <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-3 py-1.5 text-[14px] font-bold"><Coin className="size-4" /><span className="num">{fmt(balance)}</span></span>}
        </div>
        <div className="mt-2 flex gap-6 border-b border-border px-4">
          {([["explore", tr("Explore")], ["missions", tr("Missions")], ["cards", tr("My cards")]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`relative py-3 text-[15px] font-semibold ${tab === k ? "text-foreground" : "text-muted-foreground"}`}>
              {l}{tab === k && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-foreground" />}
            </button>
          ))}
        </div>

        {tab === "explore" && (
          <div className="pb-32">
            <div ref={rail} onScroll={() => requestAnimationFrame(layout)}
              className="flex snap-x snap-mandatory items-center overflow-x-auto px-[22%] pb-2 pt-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {PACKS.map((p, i) => (
                <button key={p.id} ref={(el) => { items.current[i] = el; }}
                  onClick={() => (i === idx ? setDetail(p) : items.current[i]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }))}
                  className="w-[56%] shrink-0 snap-center transition-[opacity] duration-200 will-change-transform">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/packs/${p.color}.webp`} alt={p.name} draggable={false} className="mx-auto w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.35)]" />
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-col items-center px-4 text-center">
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
            <div className="flex items-center gap-4 rounded-3xl border border-border bg-card p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/packs/green.webp" alt="" className="h-24 w-auto" />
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
          </div>
        )}

        {tab === "cards" && (
          <div className="p-4 pb-32">
            {!isAuthenticated ? <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("Connect your wallet to see your cards.")}</p>
              : !data ? <div className="flex justify-center py-16"><Mirage className="size-5 text-muted-foreground" /></div>
              : data.cards.length === 0 ? <p className="py-16 text-center text-[15px] text-muted-foreground">{tr("Open a pack to get your first card.")}</p>
              : (
                <div className="grid grid-cols-3 gap-2.5">
                  {data.cards.map((c) => <RewardCard key={c.id} rarity={c.rarity} reward={c.reward} pack={PACKS.find((p) => p.id === c.pack) ?? PACKS[0]} small />)}
                </div>
              )}
          </div>
        )}
      </div>

      {detail && <PackDetail pack={detail} balance={balance ?? null} authed={isAuthenticated} onClose={() => setDetail(null)} onOpen={() => open(detail)} />}
      {opening && <Opening pack={opening.pack} />}
      {result && <Reveal r={result} onClose={() => setResult(null)} onAgain={() => { const p = result.pack; setResult(null); void open(p); }} canAgain={canPay(result.pack)} />}
    </div>
  );
}

function PackDetail({ pack, balance, authed, onClose, onOpen }: { pack: PackDef; balance: number | null; authed: boolean; onClose: () => void; onOpen: () => void }) {
  const { tr } = useT();
  const enough = balance != null && balance >= pack.price;
  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-background">
      <div aria-hidden className="pointer-events-none fixed inset-0" style={{ background: `radial-gradient(110% 60% at 50% 22%, ${pack.hex}66 0%, ${pack.hex}1a 50%, transparent 80%)` }} />
      <div className="relative mx-auto max-w-xl px-4 pb-10">
        <button onClick={onClose} aria-label={tr("Close")} className="mt-3 flex size-10 items-center justify-center"><X className="size-6" /></button>
        <Spin pack={pack} className="mx-auto mt-2 w-[46%] max-w-[230px] drop-shadow-[0_20px_30px_rgba(0,0,0,0.35)]" />
        <div className="mt-5 text-center">
          <p className="text-[20px] font-bold">{tr(pack.name)}</p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[16px] font-semibold"><Coin className="size-5" /><span className="num">{fmt(pack.price)}</span></p>
          <p className="mt-1 text-[13px] text-muted-foreground">{tr("Win up to")} <b className="text-foreground">{short(maxWin(pack))}</b> Omero</p>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          {ODDS.map((o) => (
            <div key={o.rarity} className="rounded-2xl border border-border bg-card/80 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[15px] font-bold"><span className="size-2.5 rounded-full" style={{ background: RARITY_COLOR[o.rarity] }} />{+(o.chance * 100).toFixed(1)}%</span>
                <span className="rounded-md px-1.5 py-0.5 text-[11px] font-bold" style={{ color: RARITY_COLOR[o.rarity], background: `${RARITY_COLOR[o.rarity]}22` }}>{tr(RARITY_LABEL[o.rarity])}</span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-[13px] text-muted-foreground"><Coin className="size-3.5" />{fmt(rewardOf(pack, o.rarity))} Omero</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-[16px] font-bold">{tr("What's inside")}</p>
        <p className="mt-1 text-[14px] text-muted-foreground">{tr("One Omero card. Its rarity decides how much Omero you win, added to your balance right away.")}</p>
        <button onClick={onOpen} disabled={authed && !enough}
          className="sticky bottom-4 mt-6 h-14 w-full rounded-2xl bg-foreground text-[17px] font-bold text-background disabled:opacity-50">
          {authed && !enough ? tr("Not enough Omero") : tr("Open for {n} Omero", { n: fmt(pack.price) })}
        </button>
      </div>
    </div>
  );
}

/** Ouverture : le pack tourne de plus en plus vite, tremble, puis un éclair blanc. */
function Opening({ pack }: { pack: PackDef }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-background/95 backdrop-blur">
      <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(60% 45% at 50% 50%, ${pack.hex}88 0%, transparent 70%)` }} />
      <div className="relative animate-[pack-shake_0.12s_linear_infinite]">
        <Spin pack={pack} speed={5} className="w-[180px]" />
      </div>
      <div aria-hidden className="absolute inset-0 animate-[pack-flash_2.2s_ease-in_forwards] bg-white opacity-0" />
      <style>{`@keyframes pack-shake{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(-3px,1px) rotate(-1.5deg)}50%{transform:translate(2px,-2px) rotate(1deg)}75%{transform:translate(-1px,2px) rotate(-.5deg)}100%{transform:translate(0,0) rotate(0)}}
      @keyframes pack-flash{0%,80%{opacity:0}100%{opacity:1}}`}</style>
    </div>
  );
}

function RewardCard({ rarity, reward, pack, small = false }: { rarity: Rarity; reward: number; pack: PackDef; small?: boolean }) {
  const { tr } = useT();
  const c = RARITY_COLOR[rarity];
  return (
    <div className={`relative flex aspect-[5/7] flex-col items-center justify-center overflow-hidden rounded-[18px] border-2 bg-card ${small ? "p-2" : "p-5"}`}
      style={{ borderColor: c, boxShadow: `0 0 ${small ? 10 : 40}px ${c}55, inset 0 0 ${small ? 14 : 50}px ${c}33` }}>
      <div aria-hidden className="absolute inset-0 opacity-70" style={{ background: `radial-gradient(80% 55% at 50% 35%, ${c}44, transparent 70%)` }} />
      <Coin className={`relative ${small ? "size-12" : "size-28"}`} />
      <p className={`num relative mt-2 font-extrabold tracking-tight ${small ? "text-[15px]" : "text-[34px]"}`}>+{small ? short(reward) : fmt(reward)}</p>
      <p className={`relative font-bold uppercase tracking-wide ${small ? "text-[10px]" : "text-[13px]"}`} style={{ color: c }}>{tr(RARITY_LABEL[rarity])}</p>
      {!small && <p className="relative mt-1 text-[13px] text-muted-foreground">{tr(pack.name)}</p>}
    </div>
  );
}

/** La carte gagnée sort du pack. */
function Reveal({ r, onClose, onAgain, canAgain }: { r: Result; onClose: () => void; onAgain: () => void; canAgain: boolean }) {
  const { tr } = useT();
  return (
    <div className="fixed inset-0 z-[85] flex flex-col items-center justify-center bg-background px-6">
      <div aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(70% 50% at 50% 42%, ${RARITY_COLOR[r.rarity]}55 0%, transparent 70%)` }} />
      <div className="relative w-[62%] max-w-[260px] animate-[card-in_0.7s_cubic-bezier(.2,1.4,.4,1)_both]">
        <RewardCard rarity={r.rarity} reward={r.reward} pack={r.pack} />
      </div>
      <p className="relative mt-6 text-[22px] font-extrabold">{tr("You won {n} Omero", { n: fmt(r.reward) })}</p>
      <div className="relative mt-6 flex w-full max-w-sm gap-3">
        <button onClick={onClose} className="h-12 flex-1 rounded-2xl border border-border text-[15px] font-bold">{tr("Done")}</button>
        {canAgain && <button onClick={onAgain} className="h-12 flex-1 rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Open another")}</button>}
      </div>
      <style>{`@keyframes card-in{0%{opacity:0;transform:translateY(40px) scale(.6) rotateY(90deg)}100%{opacity:1;transform:none}}`}</style>
    </div>
  );
}
