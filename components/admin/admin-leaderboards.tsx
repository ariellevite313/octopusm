"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Admin : comptes retirés des classements (traders, créateurs, prédictions, Chill, top traders du Terminal).
 * Ajouter par adresse ou @identifiant (ex. l'ancien wallet d'un projet relancé), remettre en un toucher.
 * Les projets du hackathon se retirent depuis le classement du hackathon (bouton admin sur chaque projet).
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Mirage } from "@/components/shared/mirage";

type Row = { wallet: string; reason: string | null; created_at: string; name: string | null; avatar: string | null };

export function AdminLeaderboards() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [who, setWho] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { fetch("/api/admin/remove").then((r) => r.json()).then((j) => setRows(j.hidden ?? [])).catch(() => setRows([])); }, []);
  useEffect(() => { load(); }, [load]);

  async function send(id: string, restore: boolean) {
    setBusy(true);
    const r = await fetch("/api/admin/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "wallet", id, restore, reason: reason.trim() || undefined }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(j.error ?? "Failed"); return; }
    toast.success(restore ? "Back in the leaderboards" : "Removed from the leaderboards");
    if (!restore) { setWho(""); setReason(""); }
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight">Leaderboards</h1>
        <p className="mt-1 text-sm text-muted-foreground">Remove an account from every leaderboard (traders, creators, predictions, Chill, Terminal top traders), for example the old wallet of a project that relaunched. Hackathon projects are removed from the hackathon leaderboard itself.</p>
      </div>
      <div className="rounded-[24px] border border-border p-4">
        <p className="text-[15px] font-bold">Remove an account</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Wallet address or @username" className="h-11 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-sm" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" className="h-11 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:text-sm" />
          <button onClick={() => who.trim() && send(who.trim(), false)} disabled={busy || !who.trim()} className="h-11 rounded-xl bg-foreground px-5 text-sm font-bold text-background disabled:opacity-40">{busy ? <Mirage className="mx-auto size-4" /> : "Remove"}</button>
        </div>
      </div>
      <div className="rounded-[24px] border border-border">
        <p className="border-b border-border px-4 py-3 text-[15px] font-bold">Removed accounts {rows && <span className="text-muted-foreground">· {rows.length}</span>}</p>
        {rows === null ? <div className="flex justify-center py-8"><Mirage className="size-5" /></div>
          : rows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nobody is removed.</p>
          : rows.map((r) => (
            <div key={r.wallet} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
              <img src={thumb(r.avatar || "/omdot-icon.png", 40)} alt="" className="size-10 shrink-0 rounded-full bg-muted object-cover" />
              <div className="min-w-0 flex-1">
                <Link href={`/profile/${r.wallet}`} className="block truncate text-[14px] font-bold hover:underline">{r.name ?? `${r.wallet.slice(0, 4)}…${r.wallet.slice(-4)}`}</Link>
                <p className="truncate text-[12px] text-muted-foreground">{r.reason ?? "No reason"} · {new Date(r.created_at).toLocaleDateString()}</p>
              </div>
              <button onClick={() => send(r.wallet, true)} disabled={busy} className="h-9 shrink-0 rounded-full border border-border px-4 text-[13px] font-bold">Put back</button>
            </div>
          ))}
      </div>
    </div>
  );
}
