"use client";

/**
 * Bouton à côté de X sur le profil : OMERO, $WARREN, $AURA ou $CLT de la personne.
 * On touche le bouton, la liste s'ouvre avec les soldes ; on choisit un token et sa carte s'affiche.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, ChevronDown, X } from "lucide-react";
import { TipCard, TOKEN_INFO, type CardKind } from "@/components/social/tip-parts";
import { WarrenCard } from "@/components/warren/warren";
import { isSol } from "@/lib/social/tip-kinds";
import { WARREN_MINT } from "@/lib/warren";
import { AURA_MINT } from "@/lib/aura";
import { CLT_MINT } from "@/lib/clt";
import { useT } from "@/lib/i18n";

const KEY = "om-profile-token";
const MINT: Record<CardKind, string | null> = { omero: null, warren: WARREN_MINT, aura: AURA_MINT, clt: CLT_MINT };
const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : n >= 1 || n === 0 ? Math.floor(n).toLocaleString("en-US") : "<1");
const money = (n: number) => `$${n >= 1 || n === 0 ? n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : n.toFixed(4)}`;
type Bal = { amount: number | null; usd: number | null };

function Coin({ k, size }: { k: CardKind; size: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={TOKEN_INFO[k].logo} alt="" width={size} height={size} style={{ width: size, height: size }} className={`shrink-0 ${k === "omero" || k === "clt" ? "rounded-full object-cover" : "object-contain"}`} />;
}

export function ProfileTokens({ wallet, omero }: { wallet: string; omero: number }) {
  const { tr } = useT();
  const sol = isSol(wallet);
  const kinds: CardKind[] = sol ? ["omero", "warren", "aura", "clt"] : ["omero"];
  const [kind, setKind] = useState<CardKind>(sol ? "warren" : "omero");
  const [list, setList] = useState(false);
  const [card, setCard] = useState(false);
  const [bal, setBal] = useState<Record<string, Bal>>({});

  useEffect(() => { try { const k = localStorage.getItem(KEY) as CardKind | null; if (sol && k && k in TOKEN_INFO) setKind(k); } catch { /* choix par défaut */ } }, [sol]);
  useEffect(() => {
    if (!sol) return;
    let on = true;
    fetch(`/api/profile/holdings?wallet=${wallet}`).then((r) => (r.ok ? r.json() : {})).then((j) => { if (on) setBal(j); }).catch(() => {});
    return () => { on = false; };
  }, [wallet, sol]);

  const of = (k: CardKind): Bal => (k === "omero" ? { amount: omero, usd: null } : bal[k] ?? { amount: null, usd: null });
  // Token pas encore lancé : « Soon », jamais un solde
  const amount = (k: CardKind) => { if (k !== "omero" && !MINT[k]) return tr("Soon"); const a = of(k).amount; return a == null ? "…" : short(a); };
  const pick = (k: CardKind) => { setKind(k); setList(false); setCard(true); try { localStorage.setItem(KEY, k); } catch { /* rien */ } };
  const close = () => setCard(false);

  return (
    <div className="relative">
      <button onClick={() => setList((v) => !v)} aria-haspopup="listbox" aria-expanded={list} aria-label={tr("Tokens held")}
        className="inline-flex h-11 items-center gap-2 rounded-full border border-border pl-2 pr-3 text-[14px] font-bold text-foreground transition-colors hover:bg-muted">
        <Coin k={kind} size={28} /><span className="num">{amount(kind)}</span>
        <ChevronDown className={`size-4 text-muted-foreground transition-transform ${list ? "rotate-180" : ""}`} />
      </button>
      {list && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setList(false)} aria-hidden />
          <div role="listbox" className="absolute right-0 top-[52px] z-30 w-[264px] overflow-hidden rounded-3xl border border-border bg-card p-1.5 shadow-xl">
            {kinds.map((k) => (
              <button key={k} role="option" aria-selected={k === kind} onClick={() => pick(k)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-muted">
                <Coin k={k} size={34} />
                <span className="min-w-0 flex-1 text-[15px] font-bold text-foreground">{TOKEN_INFO[k].name}</span>
                <span className="text-right leading-tight">
                  <span className="num block text-[15px] font-bold text-foreground">{amount(k)}</span>
                  {of(k).usd != null && <span className="num block text-[12px] text-muted-foreground">{money(of(k).usd!)}</span>}
                </span>
                <Check className={`size-4 shrink-0 text-foreground ${k === kind ? "" : "invisible"}`} />
              </button>
            ))}
          </div>
        </>
      )}
      {card && createPortal(
        <div role="dialog" aria-modal="true" aria-label={TOKEN_INFO[kind].name} onClick={(e) => { if (e.target === e.currentTarget) close(); }}
          className="wcard-modal fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/70 px-6 backdrop-blur-sm">
          <div className="w-full max-w-[380px]">
            {kind === "warren" ? <WarrenCard wallet={wallet} reveal /> : <div className="wcard-rise"><TipCard kind={kind} balance={of(kind).amount} usd={of(kind).usd} wallet={wallet} /></div>}
            {MINT[kind] && (
              <div className="mt-6 text-center">
                <Link href={`/terminal?mint=${MINT[kind]}`} onClick={close} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-bold text-black">
                  <Coin k={kind} size={22} />{tr("Open in the Terminal")}
                </Link>
              </div>
            )}
          </div>
          <button onClick={close} aria-label={tr("Close")} className="absolute right-5 top-[max(20px,env(safe-area-inset-top))] flex size-10 items-center justify-center rounded-full bg-white/15 text-white"><X className="size-5" /></button>
        </div>,
        document.body,
      )}
    </div>
  );
}
