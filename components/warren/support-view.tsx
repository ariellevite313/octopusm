"use client";

/** Page « Soutenir omdot.fun » : dons en $WARREN envoyés directement au wallet d'OM, avec les soutiens. */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { WarrenLogo, WarrenTipSheet } from "@/components/warren/warren";
import { WarrenMeme } from "@/components/warren/warren-meme";
import { WARREN_TIP_AMOUNTS } from "@/lib/warren";

type Who = { wallet: string; name: string; avatar: string; amount: number; at?: string };
type Data = { to: string; total: number; donors: number; top: Who[]; recent: Who[] };
const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");

export function SupportView() {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [tab, setTab] = useState<"recent" | "top">("recent");
  const load = useCallback(() => { fetch("/api/warren/donations", { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => setD({ to: "", total: 0, donors: 0, top: [], recent: [] })); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const f = () => setTimeout(load, 5000); window.addEventListener("warren-sent", f); return () => window.removeEventListener("warren-sent", f); }, [load]);

  const donate = (a: number = WARREN_TIP_AMOUNTS[2]) => { if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; } setOpen(a); };
  const list = tab === "recent" ? d?.recent : d?.top;

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-16 pt-6">
      <div className="flex flex-col items-center text-center">
        <WarrenLogo size={84} />
        <h1 className="mt-4 text-[26px] font-extrabold tracking-tight">{tr("Support omdot.fun")}</h1>
        <p className="mt-2 max-w-sm text-[15px] text-muted-foreground">{tr("Donate $WARREN to help OM grow. Everything goes straight to the omdot.fun wallet.")}</p>
      </div>

      <div className="wc-card wc-warren wc-static !relative mt-6 !h-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="wc-deco" src="/warren.png" alt="" style={{ right: -46, bottom: -54, width: 200, height: 200, opacity: .22, transform: "rotate(-12deg)" }} />
        <div className="flex h-[30px] items-center justify-between">
          <span className="flex items-center gap-2 text-[16px] font-bold"><WarrenLogo size={26} />{tr("Donations")}</span>
          <span className="text-[13px] font-bold">omdot.fun</span>
        </div>
        <p className="num mt-6 text-[36px] font-extrabold leading-none tracking-tight">{d ? fmt(d.total) : "…"} <span className="text-[15px] font-bold opacity-75">$WARREN</span></p>
        <p className="mt-2 text-[13px] font-semibold opacity-80">{d ? tr("{n} supporters", { n: fmt(d.donors) }) : " "}</p>
        <div className="mt-5 grid grid-cols-5 gap-2">
          {WARREN_TIP_AMOUNTS.map((a) => (
            <button key={a} onClick={() => donate(a)} className="num h-10 rounded-xl bg-white/40 text-[14px] font-bold text-[#2e2104] backdrop-blur-sm transition-colors hover:bg-white/60">{a >= 1000 ? `${a / 1000}K` : a}</button>
          ))}
        </div>
        <button onClick={() => donate()} className="mt-3 h-12 w-full rounded-2xl bg-[#17120a] text-[15px] font-bold text-white">{tr("Donate $WARREN")}</button>
      </div>
      <p className="mt-2 text-center text-[12px] text-muted-foreground">{tr("Sent from your wallet, on Solana. OM never holds your keys.")}</p>

      <WarrenMeme />

      <div className="mt-8 flex border-b border-border">
        {([["recent", tr("Latest")], ["top", tr("Top supporters")]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`relative flex-1 py-3 text-[15px] font-semibold ${tab === k ? "text-foreground" : "text-muted-foreground"}`}>
            {l}{tab === k && <span className="absolute inset-x-8 bottom-0 h-[2px] rounded-full bg-foreground" />}
          </button>
        ))}
      </div>
      {!d ? (
        <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div>
      ) : !list?.length ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{tr("Be the first to support omdot.fun.")}</p>
      ) : (
        <ul>
          {list.map((u, i) => (
            <li key={`${u.wallet}-${i}`}>
              <Link href={`/profile/${u.wallet}`} className="flex items-center gap-3 py-3">
                {tab === "top" && <span className="num w-5 text-center text-[13px] font-bold text-muted-foreground">{i + 1}</span>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumb(u.avatar, 40)} alt="" className="size-10 rounded-full bg-muted object-cover" />
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{u.name}</span>
                <span className="num flex items-center gap-1.5 text-[14px] font-bold"><WarrenLogo size={18} />{fmt(u.amount)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {open != null && d?.to && <WarrenTipSheet to={d.to} name="omdot.fun" initial={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
