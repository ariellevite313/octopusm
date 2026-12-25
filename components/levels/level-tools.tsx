"use client";

/** Outils de la page des niveaux : convertisseur (USDC ou USDT vers sa monnaie) et calculatrice. */
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { FIAT } from "@/lib/fiat";

export type Coin = "usdc" | "usdt";
// eslint-disable-next-line @next/next/no-img-element
export const CoinTag = ({ coin }: { coin: Coin }) => <><img src={`/levels/${coin}.webp`} alt="" />{coin.toUpperCase()}</>;

const parse = (t: string): number | null => { const s = t.replace(/[\s\u00a0\u202f']/g, "").replace(",", "."); if (!s) return null; const x = parseFloat(s); return Number.isFinite(x) && x >= 0 ? x : 0; };
const plain = (x: number, d: number) => String(+x.toFixed(d));

export function CoinTabs({ coin, onCoin, coins }: { coin: Coin; onCoin: (c: Coin) => void; coins: Coin[] }) {
  const { tr } = useT();
  return (
    <div className="tabs" role="radiogroup" aria-label={tr("Currency of your bonus")}>
      {coins.map((c) => <button key={c} type="button" role="radio" aria-checked={c === coin} onClick={() => onCoin(c)}><CoinTag coin={c} /></button>)}
    </div>
  );
}

export function Converter({ start, coin, onCoin }: { start: number | null; coin: Coin; onCoin: (c: Coin) => void }) {
  const { tr, lang } = useT();
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [cur, setCur] = useState("XOF");
  const [a, setA] = useState(start ? plain(start, 2) : "");
  const [b, setB] = useState("");
  const rate = rates?.[cur] ?? 0;
  const dec = ["XOF", "XAF", "JPY", "KRW", "VND", "IDR", "UGX", "TZS", "RWF", "CLP"].includes(cur) ? 0 : 2;
  useEffect(() => {
    try { const c = localStorage.getItem("om-conv-cur"); if (c && FIAT.some((f) => f.code === c)) setCur(c); } catch { /* stockage bloqué */ }
    fetch("/api/fiat-rates").then((r) => r.json()).then((j) => setRates(j.rates ?? {})).catch(() => setRates({}));
  }, []);
  // Le montant en USDC ou USDT reste, la monnaie suit
  useEffect(() => { const x = parse(a); setB(x === null || !rate ? "" : plain(x * rate, dec)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [rate, dec]);
  const pick = (c: string) => { setCur(c); try { localStorage.setItem("om-conv-cur", c); } catch { /* stockage bloqué */ } };
  return (
    <>
      <h3 style={{ marginTop: 8 }}>{tr("Converter")}</h3>
      <p className="st">{tr("Type the amount to convert")}</p>
      <div className="fld">
        <input className="num" inputMode="decimal" autoComplete="off" maxLength={15} placeholder="0" aria-label={tr("Amount to convert")} value={a}
          onChange={(e) => { const v = e.target.value.replace(/[^\d.,\s]/g, ""); setA(v); const x = parse(v); setB(x === null || !rate ? "" : plain(x * rate, dec)); }} />
        <span className="un"><CoinTag coin={coin} /></span>
      </div>
      <div className="fld">
        <input className="num" inputMode="decimal" autoComplete="off" maxLength={18} placeholder="0" aria-label={tr("Amount in your currency")} value={b} disabled={!rate}
          onChange={(e) => { const v = e.target.value.replace(/[^\d.,\s]/g, ""); setB(v); const x = parse(v); setA(x === null || !rate ? "" : plain(x / rate, 2)); }} />
        <span className="un"><select aria-label={tr("Your currency")} value={cur} onChange={(e) => pick(e.target.value)}>{FIAT.map((f) => <option key={f.code} value={f.code}>{f.code} · {f.name}</option>)}</select></span>
      </div>
      <p className="note">{rates && !rate ? tr("The rate is not available right now.") : rate ? `1 ${coin.toUpperCase()} ≈ 1 $ ≈ ${rate.toLocaleString(LOCALES[lang], { maximumFractionDigits: 2 })} ${cur}. ${tr("Indicative rate.")}` : "\u00a0"}</p>
      <CoinTabs coin={coin} onCoin={onCoin} coins={["usdc", "usdt"]} />
    </>
  );
}

const OPS = "+−×÷";
/** Lit l'opération sans eval : × et ÷ avant + et −. null : rien à calculer ; NaN : impossible. */
export function compute(t: string): number | null {
  const k = t.match(/\d+(?:\.\d*)?%*|[+−×÷]/g);
  if (!k) return null;
  const num = (x: string) => parseFloat(x) / 100 ** (x.match(/%/g)?.length ?? 0);
  const q: number[] = [];
  let sign = 1, i = 0;
  if (k[0] === "−") { sign = -1; i = 1; }
  if (!/\d/.test(k[i] ?? "")) return null;
  q.push(sign * num(k[i++]));
  while (i < k.length - 1) {
    const o = k[i++], x = num(k[i++]);
    if (o === "×") q.push(q.pop()! * x); else if (o === "÷") q.push(q.pop()! / x); else q.push(o === "−" ? -x : x);
  }
  const v = q.reduce((a, b) => a + b, 0);
  return Number.isFinite(v) ? +v.toPrecision(12) : NaN;
}
const KEYS = ["C", "<", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "="];

export function Calculator({ onConvert }: { onConvert: (v: number | null) => void }) {
  const { tr, lang } = useT();
  const [s, setS] = useState({ op: "", line: "", fin: false });
  const v = compute(s.op);
  const show = v === null ? "0" : Number.isNaN(v) ? tr("Impossible") : v.toLocaleString(LOCALES[lang], { maximumFractionDigits: 8 }).replace(/^-/, "−");
  const press = (x: string) => setS((p) => {
    let { op } = p;
    const end = op.slice(-1), isOp = (c: string) => c !== "" && OPS.includes(c);
    if (x === "C") return { op: "", line: "", fin: false };
    if (x === "<") return { op: op.slice(0, -1), line: "", fin: false };
    if (x === "=") { const r = compute(op); return r === null || Number.isNaN(r) ? p : { op: String(r).replace(/^-/, "−"), line: `${op} =`, fin: true }; }
    if (isOp(x)) { if (!op) return x === "−" ? { op: "−", line: "", fin: false } : p; if (op === "−") return p; return { op: (isOp(end) ? op.slice(0, -1) : op) + x, line: "", fin: false }; }
    if (x === "%") return /\d/.test(end) ? { op: `${op}%`, line: "", fin: false } : p;
    if (p.fin) op = ""; else if (end === "%") return p;
    const num = op.split(/[+−×÷]/).pop() ?? "";
    if (x === ".") return num.includes(".") ? { ...p, op } : { op: op + (num ? "." : "0."), line: "", fin: false };
    if (num.replace(".", "").length >= 12) return p;
    return { op: (num === "0" ? op.slice(0, -1) : op) + x, line: "", fin: false };
  });
  useEffect(() => {
    const M: Record<string, string> = { "/": "÷", "*": "×", "-": "−", ",": ".", Backspace: "<", Delete: "C", Enter: "=" };
    const on = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey) return; const x = M[e.key] ?? e.key; if (KEYS.includes(x)) { e.preventDefault(); press(x); } };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  const label: Record<string, string> = { C: tr("Clear all"), "<": tr("Delete") };
  return (
    <>
      <h3 style={{ marginTop: 8 }}>{tr("Calculator")}</h3>
      <p className="kt num">{s.line || s.op.replace(/([+−×÷])/g, " $1 ").trim() || "\u00a0"}</p>
      <p className="kr num" aria-live="polite" style={{ fontSize: show.length > 15 ? 26 : show.length > 11 ? 34 : 46 }}>{show}</p>
      <div className="ks">
        {KEYS.map((k) => (
          <button key={k} type="button" aria-label={label[k]} onClick={() => press(k)} className={`${"÷×−+=".includes(k) ? "o" : "C<%".includes(k) ? "f" : ""}${k === "0" ? " z" : ""}`}>
            {k === "<" ? <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5m0-5-5 5" /></svg> : k}
          </button>
        ))}
      </div>
      <button type="button" className="tc" onClick={() => onConvert(v !== null && v > 0 ? v : null)}>{tr("Convert this amount")}</button>
    </>
  );
}
