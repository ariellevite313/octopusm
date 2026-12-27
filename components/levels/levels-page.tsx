"use client";

/** Niveaux de gains : jauge, primes, cadeaux, outils. Design validé (maquette « Niveaux »), posé directement sur le fond du site. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { LOCALES, T } from "@/lib/i18n-mark";
import { useAuth } from "@/providers/auth-provider";
import { EARNING_LEVELS as L, LAST_LEVEL, LEGEND_VALUE, PAY_FROM_USD, REVIEW_FROM_USD, shareOf, totalPct } from "@/lib/earning-levels";
import { justSwiped, LevelVisual } from "@/components/levels/level-visual";
import { Calculator, CoinTabs, CoinTag, Converter, type Coin } from "@/components/levels/level-tools";
import { Mirage } from "@/components/shared/mirage";
import "@/components/levels/levels.css";

type Claim = { id: string; levels: number[]; amount_usd: number | string; has_gift: boolean; coin: Coin; status: "review" | "ready" | "paid" | "rejected"; paid_tx: string | null; reason: string | null; created_at: string };
type Data = { total: number; parts: { tokens: number; markets: number; referral: number }; level: number; pending: number; claimable: number[]; claimableUsd: number; payable: boolean; claims: Claim[]; coins: Coin[] };
type SheetKind = { k: "level"; i: number } | { k: "source"; i: number } | { k: "conv"; v: number | null } | { k: "calc" } | { k: "claim" };

const SOURCES = [
  { key: "tokens", row: T("Fees from the tokens you launched"), title: T("Your launched tokens"), text: T("Each buy and sell of your token pays fees. Your creator share counts here once you claim it."), tips: [T("Launch a token on OM"), T("Make it known: the more volume, the higher the bar"), T("Only claims read on the blockchain count")] },
  { key: "markets", row: T("Prediction markets you created"), title: T("Your prediction markets"), text: T("You create a market, people predict, and your creator share in USDC counts here."), tips: [T("Create a clear market with an end date"), T("Share it to bring people"), T("It counts once the market is finished and checked")] },
  { key: "referral", row: T("Direct referrals"), title: T("Your direct referrals"), text: T("You receive a share of the fees of the people you invited yourself."), tips: [T("Share your invite link"), T("One level only: the people they invite do not count"), T("Your share goes up with your level, from 10% to 30%")] },
] as const;
const STATUS = { review: T("Waiting for approval"), ready: T("Approved, payment coming"), paid: T("Paid"), rejected: T("Declined") } as const;

const Chev = () => <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m9 5 7 7-7 7" /></svg>;
const Row = ({ a, children }: { a: string; children: ReactNode }) => <div className="row"><span>{a}</span><b className="num">{children}</b></div>;
// eslint-disable-next-line @next/next/no-img-element
const Badge = ({ i, className, off }: { i: number; className?: string; off?: boolean }) => <img src={`/levels/${Math.max(0, i)}.webp`} alt="" className={className} style={off ? { filter: "grayscale(1) opacity(.5)" } : undefined} />;

export function LevelsPage() {
  const { tr, lang } = useT();
  const { walletAddress, isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [open, setOpen] = useState(false);
  const [coin, setCoin] = useState<Coin>("usdc");
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState<number | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => { setHost(document.body); }, []);

  const loc = LOCALES[lang];
  const usd = useCallback((n: number) => `${n.toLocaleString(loc, { minimumFractionDigits: n < 1000 && n % 1 ? 2 : 0, maximumFractionDigits: n < 1000 ? 2 : 0 })} $`, [loc]);
  const plain = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 2 });
  const Pay = ({ v }: { v: number }) => <span className="pm" style={{ color: "inherit" }}>{plain(v)}<CoinTag coin={coin} /></span>;

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/levels", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j); setErr(null);
      if (!(j.coins as Coin[]).includes("usdt")) setCoin("usdc");
      return j as Data;
    } catch (e) { setErr((e as Error).message || "Could not read your level right now, try again"); return null; }
  }, []);
  useEffect(() => {
    if (!isAuthenticated || !walletAddress) { setD(null); return; }
    void load().then((j) => {
      // Niveau passé depuis la dernière visite : la fenêtre s'ouvre une seule fois
      const top = j?.claimable.length ? Math.max(...j.claimable) : -1;
      if (top < 0) return;
      const key = `om-level-seen:${walletAddress}`;
      try { if (Number(localStorage.getItem(key) ?? -1) >= top) return; localStorage.setItem(key, String(top)); } catch { /* stockage bloqué */ }
      setUp(top);
    });
  }, [isAuthenticated, walletAddress, load]);

  const show = (s: SheetKind, from?: HTMLElement | null) => { if (from) back.current = from; setSheet(s); requestAnimationFrame(() => setOpen(true)); };
  const close = useCallback(() => { setOpen(false); setTimeout(() => setSheet(null), 300); back.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!open && up === null) return;
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") { if (up !== null) setUp(null); else close(); } };
    addEventListener("keydown", on);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", on); document.body.style.overflow = o; };
  }, [open, up, close]);

  async function claim() {
    setBusy(true);
    try {
      const r = await fetch("/api/levels/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coin }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Could not send your request, try again");
      toast.success(tr("Request sent"));
      close(); await load();
    } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(false);
  }

  const lvl = d?.level ?? -1, total = d?.total ?? 0, max = lvl === LAST_LEVEL, next = max ? null : L[lvl + 1];
  const from = lvl < 0 ? 0 : L[lvl].min;
  const p = next ? Math.max(0, Math.min(1, (total - from) / (next.min - from))) : 1;
  const waiting = d?.claims.find((c) => c.status === "review" || c.status === "ready");
  const giftLine = (i: number) => (L[i].gift ? (i === LAST_LEVEL ? tr(L[i].gift!.name) : tr("the equivalent of: {gift}", { gift: tr(L[i].gift!.name) })) : `+${usd(L[i].reward)}`);
  const tap = (f: (el: HTMLElement) => void) => (e: React.MouseEvent<HTMLElement>) => { if (justSwiped()) return; f(e.currentTarget); };

  const level = (i: number) => {
    const l = L[i], done = i <= lvl;
    return (
      <>
        <LevelVisual level={i} free />
        <Badge i={i} className="bs" />
        <h3>{l.name}</h3>
        <p className="st">{done ? tr("Level reached") : tr("{amount} left to earn", { amount: usd(Math.max(0, Math.round((l.min - total) * 100) / 100)) })}</p>
        <div className="in">
          <Row a={tr("Earnings to reach")}>{usd(l.min)}</Row>
          {l.gift && <Row a={tr("Gift")}>{tr(l.gift.name)}</Row>}
          {l.gift?.state && <Row a={tr("Condition")}>{tr(l.gift.state)}</Row>}
          {l.gift?.year && <Row a={tr("Year")}>{l.gift.year}</Row>}
          {i === LAST_LEVEL ? <Row a={tr("Value")}>{usd(LEGEND_VALUE[0])} - {usd(LEGEND_VALUE[1])}</Row>
            : <Row a={l.gift ? tr("You receive the equivalent") : tr("Bonus of this level")}><Pay v={l.reward} /></Row>}
          <Row a={tr("All bonuses added")}>{tr("{pct}% of earnings", { pct: plain(totalPct(i)) })}</Row>
          <Row a={tr("Your share of your referrals' fees")}>{l.share} %</Row>
        </div>
        <h4>{tr("Example")}</h4>
        <p className="st" style={{ textAlign: "left" }}>{tr("A person you invited buys $1,000 in the Terminal. OM collects $3 in fees and you receive ${amount}.", { amount: (3 * l.share / 100).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</p>
        <h4>{tr("Good to know")}</h4>
        <ul>
          <li>{!l.gift ? tr("The bonus is paid once.") : i === LAST_LEVEL ? tr("This gift is arranged directly with the OM admin.") : tr("You receive the value of the gift in USDC or USDT, not the object. The photo is an example.")}</li>
          <li>{tr("Bonuses are paid from {amount}. Yours add up until then.", { amount: usd(PAY_FROM_USD) })}</li>
          <li>{tr("Only what you earn from {date} counts. Everyone starts from zero that day.", { date: new Date("2026-12-27T12:00:00Z").toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) })}</li>
          <li>{tr("From {amount}, the OM admin approves each bonus before payment.", { amount: usd(REVIEW_FROM_USD) })}</li>
          <li>{tr("Nothing to buy: everyone can reach it.")}</li>
        </ul>
      </>
    );
  };
  const body = (s: SheetKind) => {
    if (s.k === "level") return level(s.i);
    if (s.k === "conv") return <Converter key={String(s.v)} start={s.v} coin={coin} onCoin={setCoin} />;
    if (s.k === "calc") return <Calculator onConvert={(v) => setSheet({ k: "conv", v })} />;
    if (s.k === "source") {
      const q = SOURCES[s.i], v = d?.parts[q.key] ?? 0;
      return (
        <>
          <h3 style={{ marginTop: 8 }}>{tr(q.title)}</h3><p className="st">{tr(q.text)}</p>
          <div className="in"><Row a={tr("Earned here")}>{usd(v)}</Row><Row a={tr("Part of your earnings")}>{total ? Math.round((v / total) * 100) : 0} %</Row></div>
          <h4>{tr("To move the bar up")}</h4><ul>{q.tips.map((t) => <li key={t}>{tr(t)}</li>)}</ul>
        </>
      );
    }
    return (
      <>
        <h3 style={{ marginTop: 8 }}>{tr("Receive my bonus")}</h3>
        <p className="st">{(d?.claimable ?? []).map((i) => L[i].name).join(", ")}</p>
        <div className="in"><Row a={tr("You will receive")}><Pay v={d?.claimableUsd ?? 0} /></Row></div>
        {(d?.coins.length ?? 0) > 1 && <CoinTabs coin={coin} onCoin={setCoin} coins={d!.coins} />}
        <ul style={{ marginTop: 16 }}>
          <li>{tr("Paid to the wallet you are connected with.")}</li>
          {((d?.claimableUsd ?? 0) >= REVIEW_FROM_USD || d?.claimable.includes(LAST_LEVEL)) && <li>{tr("The OM admin approves this request before payment.")}</li>}
        </ul>
        <button type="button" className="go" onClick={claim} disabled={busy}>{busy ? <Mirage className="mx-auto size-5" /> : tr("Send my request")}</button>
      </>
    );
  };

  return (
    <div className="lx"><div className="lx-main">
      <section className="card hero">
        <button type="button" className="hbtn" aria-label={tr("Details of my level")} onClick={(e) => show({ k: "level", i: Math.max(0, lvl) }, e.currentTarget)}><Badge i={lvl} className="big" off={lvl < 0} /></button>
        <h1>{lvl < 0 ? tr("No level yet") : L[lvl].name}</h1>
        <p className="sub">{tr("{pct}% of your referrals' fees", { pct: String(shareOf(lvl)) })}</p>
        <p className="gain num">{isAuthenticated && !d && !err ? <Mirage className="mx-auto size-8" /> : usd(total < 1000 ? Math.round(total * 100) / 100 : Math.round(total))}</p>
        <p className="sub">{tr("earned on OM")}</p>
        <div className="gz">
          <Badge i={lvl} off={lvl < 0} />
          <div className="tr" role="progressbar" aria-label={tr("Progress to the next level")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(p * 100)}>
            <div className="fl" style={{ "--p": p, "--c": `linear-gradient(90deg,${L[Math.min(LAST_LEVEL, lvl + 1)].colors.join(",")})` } as React.CSSProperties}><i /><b /><u /></div>
          </div>
          {!max && <span className={p > 0.9 ? "" : "opacity-55 grayscale"} style={{ flex: "none" }}><Badge i={lvl + 1} /></span>}
        </div>
        <div className="ends num"><span>{usd(from)}</span><span>{Math.floor(p * 100)} %</span><span>{next ? usd(next.min) : ""}</span></div>
        <button type="button" className="hbtn next" onClick={(e) => show({ k: "level", i: Math.min(LAST_LEVEL, lvl + 1) }, e.currentTarget)}>
          {next ? <>{tr("{amount} more to reach {level}", { amount: usd(Math.max(0, Math.round((next.min - total) * 100) / 100)), level: next.name })}<br />{tr("and receive {bonus}", { bonus: giftLine(lvl + 1) })}</> : <b>{tr("Highest level reached.")}</b>}
        </button>
        {!isAuthenticated && <button type="button" className="go" style={{ marginTop: 16 }} onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))}>{tr("Connect wallet")}</button>}
        {err && <p className="note">{tr(err)} <button type="button" onClick={() => void load()} className="underline">{tr("Try again")}</button></p>}
        {!!d?.pending && <p className="note">{tr("Some of your claims are still being checked on the blockchain.")}</p>}
        {d && (waiting || d.claimable.length > 0) && (
          <div className="pay">
            {waiting ? <><p className="v num"><Pay v={Number(waiting.amount_usd)} /></p><p className="sub">{tr(STATUS[waiting.status])}</p></>
              : <><p className="sub">{tr("Bonus ready")}</p><p className="v num"><Pay v={d.claimableUsd} /></p>{d.payable ? <button type="button" className="go" onClick={(e) => show({ k: "claim" }, e.currentTarget)}>{tr("Receive my bonus")}</button> : <p className="note">{tr("Bonuses are paid from {amount}. Yours add up until then.", { amount: usd(PAY_FROM_USD) })}</p>}</>}
          </div>
        )}
      </section>

      <h2>{tr("Tools")}</h2>
      <section className="card">
        <button type="button" className="row tap" onClick={(e) => show({ k: "conv", v: null }, e.currentTarget)}><span style={{ color: "var(--fg)" }}><b style={{ display: "block" }}>{tr("Converter")}</b><small style={{ color: "var(--mut)", fontSize: 13 }}>{tr("USDC or USDT to your currency")}</small></span><Chev /></button>
        <button type="button" className="row tap" onClick={(e) => show({ k: "calc" }, e.currentTarget)}><span style={{ color: "var(--fg)" }}><b style={{ display: "block" }}>{tr("Calculator")}</b><small style={{ color: "var(--mut)", fontSize: 13 }}>{tr("For quick sums")}</small></span><Chev /></button>
      </section>

      <h2>{tr("Where your earnings come from")}</h2>
      <section className="card">
        {SOURCES.map((s, i) => <button key={s.key} type="button" className="row tap" onClick={(e) => show({ k: "source", i }, e.currentTarget)}><span>{tr(s.row)}</span><span className="r"><b className="num" style={{ color: "var(--fg)" }}>{usd(Math.round((d?.parts[s.key] ?? 0) * 100) / 100)}</b><Chev /></span></button>)}
      </section>

      {!!d?.claims.length && (
        <>
          <h2>{tr("Your bonuses")}</h2>
          <section className="card">
            {d.claims.map((c) => <div key={c.id} className="row"><span>{c.levels.map((i) => L[i]?.name).join(", ")}<br /><small>{tr(STATUS[c.status])}{c.status === "rejected" && c.reason ? `: ${c.reason}` : ""}</small></span><b className="num pm">{plain(Number(c.amount_usd))}<CoinTag coin={c.coin} /></b></div>)}
          </section>
        </>
      )}

      <section>
        {L.map((l, i) => (
          <div key={l.name} role="button" tabIndex={0} className={`card gift tap ${i <= lvl ? "won" : ""}`} onClick={tap((el) => show({ k: "level", i }, el))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show({ k: "level", i }, e.currentTarget); } }}>
            <LevelVisual level={i} />
            <div className="gb"><Badge i={i} className="bd" /><span className="gt"><span className="gn">{l.name}</span>{i <= lvl && <span className="ok">{tr("Reached")}</span>}</span><span className="dt">{tr("Details")}<Chev /></span></div>
          </div>
        ))}
      </section>

      <p className="note fin">{tr("Nobody promises you money. Bonuses are optional, subject to conditions, and can change. All added, they never exceed 5% of earnings. For gifts, you receive the equivalent in USDC or USDT. Photos are examples.")}</p>
      <p className="nb">{tr("NB: please read")} <Link href="/policy" className="underline underline-offset-2">{tr("our policy")}</Link> {tr("before using omdot.fun.")}</p>
    </div>

    {host && createPortal(
      <div className="lx">
        <div className={`sh ${open ? "show" : ""}`} role="dialog" aria-modal="true" aria-label={tr("Details")} inert={!open} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="sb">{sheet && <><div className="gr" />{body(sheet)}<button type="button" className="tc" onClick={close}>{tr("Close")}</button></>}</div>
        </div>
        {up !== null && (
          <div className="up show" role="dialog" aria-modal="true" aria-label={tr("New level")}><div>
            <Badge i={up} className="uim" /><h3>{L[up].name}</h3><p>{tr("Bonus unlocked")}</p>
            <p className="pr num lg">+<Pay v={d?.claimableUsd ?? 0} /></p>
            <LevelVisual level={up} free />
            {d?.payable && !waiting ? <><button type="button" onClick={() => { setUp(null); show({ k: "claim" }); }}>{tr("Receive my bonus")}</button><br /><button type="button" className="go2" onClick={() => setUp(null)}>{tr("Later")}</button></>
              : <><p style={{ marginTop: 14 }}>{tr("Bonuses are paid from {amount}. Yours add up until then.", { amount: usd(PAY_FROM_USD) })}</p><button type="button" onClick={() => setUp(null)}>{tr("Continue")}</button></>}
          </div></div>
        )}
      </div>, host)}
    </div>
  );
}
