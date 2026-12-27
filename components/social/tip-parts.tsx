"use client";

/** Morceaux communs de la fenêtre de tip : le choix du token et la carte de la personne, avec son solde qui défile. */
import { CLT_MINT } from "@/lib/clt";
import { CountUp } from "@/components/shared/count-up";
import { Aurora, HoloEmblem } from "@/components/shared/card-fx";
import { AURA_COIN } from "@/lib/aura";
import { cardAmount } from "@/lib/ui/count";
import type { TipKind } from "@/lib/social/tip-kinds";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";

export type { TipKind };
/** Tokens qui ont une carte : ceux des tips, plus ClawdTrust (profil) */
export type CardKind = TipKind | "clt";
export const TOKEN_INFO: Record<CardKind, { name: string; unit: string; logo: string }> = {
  omero: { name: "Omero", unit: "OMERO", logo: "/octo-coin.png" },
  warren: { name: "$WARREN", unit: "WARREN", logo: "/warren.png" },
  aura: { name: "$AURA", unit: "AURA", logo: AURA_COIN },
  clt: { name: "$CLT", unit: "CLT", logo: "/clawdtrust-coin.png" },
};

export function TipPicker({ kinds, kind, onKind, disabled }: { kinds: TipKind[]; kind: TipKind; onKind: (k: TipKind) => void; disabled?: boolean }) {
  if (kinds.length < 2) return null;
  return (
    <div className="mb-3 flex gap-2">
      {kinds.map((k) => (
        <button key={k} type="button" aria-pressed={kind === k} disabled={disabled} onClick={() => onKind(k)}
          className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl px-1.5 text-[13px] font-bold ${kind === k ? "border-2 border-foreground" : "border border-border text-muted-foreground hover:bg-muted"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={TOKEN_INFO[k].logo} alt="" className={`size-[22px] shrink-0 ${k === "omero" ? "rounded-full object-cover" : "object-contain"}`} /><span className="truncate">{TOKEN_INFO[k].name}</span>
        </button>
      ))}
    </div>
  );
}

/** Mesures écrites sur la carte elle-même : presque toute la largeur de la fenêtre, aux proportions d'une carte bancaire (iPhone compris). */
const CARD_BOX = { position: "relative", left: "auto", right: "auto", boxSizing: "border-box", width: "calc(100% + 16px)", minWidth: "calc(100% + 16px)", marginLeft: -8, marginRight: -8, height: 196 } as const;

export function TipCard({ kind, balance, usd, wallet }: { kind: CardKind; balance: number | null; usd?: number | null; /** Titulaire de la carte (absent : la personne connectée) */ wallet?: string }) {
  const { tr } = useT();
  const { walletAddress } = useAuth();
  const owner = wallet ?? walletAddress;
  const size = balance != null && balance >= 1e8 ? "text-[27px]" : "text-[34px]";
  return (
    <div className={`wc-card wc-static mb-3 shrink-0 wc-${kind}`} style={CARD_BOX}>
      {kind === "omero" && <Aurora colors={["#ffc07a", "#ff4d1a", "#ffe2a8"]} />}
      {kind === "warren" && <Aurora colors={["rgba(255,250,225,.55)", "rgba(255,236,170,.4)", "rgba(255,255,255,.35)"]} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {kind === "omero" && <img className="wc-deco" src="/profile/omero-peek.png" alt="" style={{ right: -24, bottom: -72, width: 224, opacity: .28, transform: "rotate(-12deg)" }} />}
      {kind === "clt" && <Aurora colors={["#3d6bff", "#0a1cff", "#7aa2ff"]} />}
      {kind === "warren" && <HoloEmblem src="/warren.png" style={{ right: 2, top: 30, width: 142, height: 142 }} />}
      <div className="flex h-[34px] items-start justify-between">
        {kind === "aura"
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src="/aura/aura-city.svg" alt="Aura City" className="h-[46px] w-auto" />
          // eslint-disable-next-line @next/next/no-img-element
          : <span className="flex items-center gap-2 text-[16px] font-bold"><img src={TOKEN_INFO[kind].logo} alt="" className={`size-[26px] ${kind === "omero" || kind === "clt" ? "rounded-full object-cover" : "object-contain"}`} />{kind === "omero" ? "Omero" : kind === "clt" ? "ClawdTrust" : "Warren"}</span>}
        <span className="num text-[15px] font-bold">{usd != null ? `$${usd >= 0.01 || usd === 0 ? usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : usd.toFixed(4)}` : kind === "aura" ? "$AURA" : ""}</span>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[.1em] opacity-80">{tr("Balance")}</p>
          <p className={`num whitespace-nowrap ${size} font-extrabold leading-tight tracking-tight tabular-nums`}>
            {kind === "clt" && !CLT_MINT ? tr("Soon") : balance == null ? "…" : <CountUp value={balance} format={cardAmount} />} <span className="text-[14px] font-bold opacity-80">{TOKEN_INFO[kind].unit}</span>
          </p>
        </div>
        {owner && <p className="wc-emb shrink-0 pb-1 font-mono text-[12px] font-semibold">•••• {owner.slice(-4)}</p>}
      </div>
    </div>
  );
}
