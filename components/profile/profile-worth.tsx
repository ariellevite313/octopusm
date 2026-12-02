"use client";

/** Profil : ce que la personne a dans son portefeuille, en dollars, et la variation sur 24 h (à la place du total gagné). */
import { useEffect, useState } from "react";
import { fmt } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ProfileShareButton } from "@/components/profile/profile-share";

export function ProfileWorth({ wallet, share }: { wallet: string; share?: { wallet: string; name: string } }) {
  const { tr } = useT();
  const [v, setV] = useState<{ total: number; change24h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    fetch(`/api/profile/worth?wallet=${encodeURIComponent(wallet)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) setV({ total: Number(j.total) || 0, change24h: Number(j.change24h) || 0 }); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [wallet]);

  const before = v ? v.total - v.change24h : 0;
  const pct = v && before > 0 ? (v.change24h / before) * 100 : 0;
  const up = (v?.change24h ?? 0) >= 0;

  return (
    <div className="flex items-start justify-between gap-3 pt-1">
      <div className="min-w-0">
        <p className="mb-0.5 text-sm text-muted-foreground">{tr("In wallet")}</p>
        {v ? (
          <>
            <p className="num text-[40px] font-bold leading-[1.05] tracking-[-0.035em]">${fmt(v.total)}</p>
            {Math.abs(v.change24h) >= 0.01 && (
              <p className={`num mt-1.5 flex items-center gap-2 text-[13px] font-semibold ${up ? "text-emerald-500" : "text-red-500"}`}>
                <span>{up ? "+" : "-"}${fmt(Math.abs(v.change24h))}</span>
                <span className={`rounded-md px-1.5 py-0.5 ${up ? "bg-emerald-500/10" : "bg-red-500/10"}`}>{up ? "↑" : "↓"} {Math.abs(pct).toFixed(1)}%</span>
                <span className="font-normal text-muted-foreground">{tr("24h")}</span>
              </p>
            )}
          </>
        ) : failed ? (
          <p className="num text-[40px] font-bold leading-[1.05] tracking-[-0.035em] text-muted-foreground">-</p>
        ) : (
          <div className="mt-1 h-10 w-44 animate-pulse rounded-xl bg-muted" />
        )}
      </div>
      {share && <ProfileShareButton wallet={share.wallet} name={share.name} />}
    </div>
  );
}
