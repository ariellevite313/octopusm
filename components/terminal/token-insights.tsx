"use client";

/**
 * Ligne d'infos d'un token dans le Terminal (style Axiom) : âge, réseaux sociaux et recherche sur X, holders,
 * top 10, dev, snipers, insiders, bundlers, LP brûlée ou verrouillée, taxe, autorités mint et freeze, profil DexScreener
 * payé, boosts et transactions de la dernière heure. Une seule ligne qui défile, sans cases.
 * Vert : bon signe · rouge : risque · gris : inconnu. Le nom de chaque info est dans son infobulle.
 */
import { AURA_MINT } from "@/lib/aura";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Boxes, ChefHat, Clock, Crosshair, Crown, Flame, Ghost, Globe, Percent, Rocket, Search, Send, ShieldCheck, Snowflake, Users, ArrowLeftRight, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { TerminalChain, TerminalToken } from "@/lib/terminal";
import type { Security } from "@/lib/terminal-security";

type Pct = { wallets: string[]; pct: number } | null;
const SOL_MINT = "So11111111111111111111111111111111111111112";

function age(iso: string | null): string | null {
  if (!iso) return null;
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${Math.round(m)}m` : m < 1440 ? `${Math.round(m / 60)}h` : m < 525600 ? `${Math.round(m / 1440)}d` : `${(m / 525600).toFixed(1)}y`;
}
const fmtPct = (n: number) => `${n >= 10 ? n.toFixed(1) : n.toFixed(2)}%`;
const int = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

type Info = { label: string; value: React.ReactNode; tone: "good" | "bad" | "muted" | "plain"; help: string; x: number; y: number };
type Open = (i: Info) => void;

function Item({ label, tone = "muted", href, help, onOpen, children }: { label: string; tone?: "good" | "bad" | "muted" | "plain"; href?: string; help?: string; onOpen?: Open; children: React.ReactNode }) {
  const cls = `inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold ${tone === "good" ? "text-up" : tone === "bad" ? "text-down" : tone === "plain" ? "text-foreground" : "text-muted-foreground"}`;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer nofollow" title={label} aria-label={label} className={`${cls} hover:text-foreground`}>{children}</a>;
  if (!help || !onOpen) return <span title={label} aria-label={label} className={`num ${cls}`}>{children}</span>;
  return (
    <button type="button" title={label} aria-label={label} aria-haspopup="dialog" className={`num ${cls}`}
      onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpen({ label, value: children, tone, help, x: r.left + r.width / 2, y: r.bottom }); }}>
      {children}
    </button>
  );
}

/** Petite fenêtre de détail : se ferme avec la croix ou en touchant ailleurs */
function InfoPop({ info, onClose }: { info: Info; onClose: () => void }) {
  const { tr } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const t = setTimeout(() => document.addEventListener("pointerdown", off), 0);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", onClose, { passive: true });
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", onClose); };
  }, [onClose]);
  const w = Math.min(280, window.innerWidth - 24);
  const left = Math.max(12, Math.min(window.innerWidth - w - 12, info.x - w / 2));
  const col = info.tone === "good" ? "text-up" : info.tone === "bad" ? "text-down" : "text-foreground";
  return (
    <div ref={ref} role="dialog" aria-label={info.label} style={{ left, top: info.y + 8, width: w }}
      className="fixed z-[130] rounded-2xl border border-border bg-background p-3.5 shadow-xl">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-bold text-foreground">{info.label}</p>
        <button type="button" onClick={onClose} aria-label={tr("Close")} className="-mr-1 -mt-1 flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <p className={`num mt-1 inline-flex items-center gap-1 text-[18px] font-bold ${col}`}>{info.value}</p>
      <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">{info.help}</p>
    </div>
  );
}

const XIcon = () => <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden><path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" /></svg>;

export function TokenInsights({ t, chain, mint }: { t: TerminalToken; chain: TerminalChain; mint: string }) {
  const { tr } = useT();
  const [sec, setSec] = useState<Security | null>(null);
  const [bots, setBots] = useState<Pct>(null);
  const [bundle, setBundle] = useState<Pct>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const o = setInfo;
  const close = useCallback(() => setInfo(null), []);
  const sol = chain === "solana" && mint !== SOL_MINT;

  useEffect(() => {
    let off = false;
    setSec(null); setBots(null); setBundle(null);
    if (mint === SOL_MINT) return;
    fetch(`/api/terminal/security?chain=${chain}&mint=${encodeURIComponent(mint)}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j?.checks) setSec(j as Security); }).catch(() => {});
    if (chain === "solana") {
      fetch(`/api/terminal/bots?mint=${mint}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d?.available) setBots({ wallets: d.wallets ?? [], pct: Number(d.pct) || 0 }); }).catch(() => {});
      fetch(`/api/launchpad/bundle/${mint}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d?.available) setBundle({ wallets: d.wallets ?? [], pct: Number(d.pct) || 0 }); }).catch(() => {});
    }
    return () => { off = true; };
  }, [chain, mint]);

  const check = (k: string) => sec?.checks.find((c) => c.key === k) ?? null;
  const tone = (ok: boolean | null | undefined) => (ok == null ? "muted" : ok ? "good" : "bad") as "good" | "bad" | "muted";
  const x = t.dex?.socials.find((s) => s.type === "twitter")?.url;
  const tg = t.dex?.socials.find((s) => s.type === "telegram")?.url;
  const a = age(t.createdAt);
  const top10 = check("top10"), dev = check("dev"), ins = check("insiders"), lp = check("lp"), mintA = check("mint"), freeze = check("freeze");
  const tax = check("fee") ?? check("tax");

  return (
    <div className="scrollbar-none -mx-4 flex items-center gap-4 overflow-x-auto px-4 py-1">
      {a && <Item label={tr("Age")} tone="plain" help={tr("Time since the pool was created.")} onOpen={o}><Clock className="size-3.5" />{a}</Item>}
      {x && <Item label="X" href={x}><XIcon /></Item>}
      {t.dex?.website && <Item label={tr("Website")} href={t.dex.website}><Globe className="size-3.5" /></Item>}
      {tg && <Item label="Telegram" href={tg}><Send className="size-3.5" /></Item>}
      <Item label={tr("Search on X")} href={`https://x.com/search?q=${encodeURIComponent(mint)}&f=live`}><Search className="size-3.5" /></Item>
      {sec?.holders != null && <Item label={tr(mint === AURA_MINT ? "Gamers" : "Holders")} tone="plain" help={tr("Number of wallets holding this token.")} onOpen={o}><Users className="size-3.5" />{int(sec.holders)}</Item>}
      {top10 && top10.value !== "-" && <Item label={tr(mint === AURA_MINT ? "Top 10 Gamers" : "Top 10 holders")} help={tr("Share of the supply held by the 10 largest wallets, pools and lockers excluded. Green below 30%.")} onOpen={o} tone={tone(top10.ok)}><Crown className="size-3.5" />{top10.value}</Item>}
      {dev && dev.value !== "-" && <Item label={tr("Dev holds")} help={tr("Share of the supply still held by the creator wallet. Green below 5%.")} onOpen={o} tone={tone(dev.ok)}><ChefHat className="size-3.5" />{dev.value}</Item>}
      {sol && bots && <Item label={tr("Snipers")} help={tr("Share of the supply held by bots that bought right after launch. Green below 10%.")} onOpen={o} tone={tone(bots.pct < 10)}><Crosshair className="size-3.5" />{fmtPct(bots.pct)}</Item>}
      {ins && ins.value !== "-" && <Item label={tr("Insiders")} help={tr("Wallets linked to each other by transfers: number of wallets, then the share of the supply they hold (RugCheck). Red from 10%: it can be one person spreading tokens over several wallets.")} onOpen={o} tone={tone(ins.ok)}><Ghost className="size-3.5" />{ins.value}</Item>}
      {sol && bundle && <Item label={tr("Bundlers")} help={tr("Wallets that bought in the same block as the launch: number of wallets, then the share of the supply they hold. Green below 10%.")} onOpen={o} tone={tone(bundle.pct < 10)}><Boxes className="size-3.5" />{bundle.wallets.length}/{fmtPct(bundle.pct)}</Item>}
      {lp && lp.value !== "-" && <Item label={tr("LP locked or burned")} help={tr("Share of the liquidity that is locked or burned. Green from 90%: the liquidity cannot be pulled.")} onOpen={o} tone={tone(lp.ok)}><Flame className="size-3.5" />{lp.value}</Item>}
      {tax && <Item label={tr("Tax")} help={tr("Fee taken on each transfer. 0% is normal.")} onOpen={o} tone={tone(tax.ok)}><Percent className="size-3.5" />{tax.value}</Item>}
      {mintA && <Item label={tr("Mint authority")} help={tr("On: the creator can print new tokens. Off is safe.")} onOpen={o} tone={tone(mintA.ok)}><ShieldCheck className="size-3.5" />{mintA.ok ? tr("Mint off") : tr("Mint on")}</Item>}
      {freeze && <Item label={tr("Freeze authority")} help={tr("On: the creator can freeze wallets. Off is safe.")} onOpen={o} tone={tone(freeze.ok)}><Snowflake className="size-3.5" />{freeze.ok ? tr("Freeze off") : tr("Freeze on")}</Item>}
      {t.dex && <Item label={tr("DexScreener profile")} help={tr("Whether the team paid for a DexScreener profile.")} onOpen={o} tone={t.dex.paid ? "good" : "muted"}><span className="text-[12px] font-bold">DS</span>{t.dex.paid ? tr("Paid") : tr("Not paid")}</Item>}
      {(t.dex?.boost ?? 0) > 0 && <Item label={tr("DexScreener boosts")} help={tr("DexScreener boosts bought for this token.")} onOpen={o} tone="plain"><Rocket className="size-3.5" />{t.dex!.boost}</Item>}
      {t.txns1h && <Item label={tr("1h TXs")} help={tr("Transactions in the last hour: buys in green, sells in red.")} onOpen={o} tone="plain"><ArrowLeftRight className="size-3.5" />{int(t.txns1h.buys + t.txns1h.sells)}<span className="text-up">{int(t.txns1h.buys)}</span>/<span className="text-down">{int(t.txns1h.sells)}</span></Item>}
      {sec?.rugged && <Item label={tr("Rugged")} help={tr("RugCheck flagged this token as rugged.")} onOpen={o} tone="bad">{tr("Rugged")}</Item>}
      {info && createPortal(<InfoPop info={info} onClose={close} />, document.body)}
    </div>
  );
}
