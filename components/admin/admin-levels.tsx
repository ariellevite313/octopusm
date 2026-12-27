"use client";

/** Admin : niveaux de gains. Primes à payer (l'admin paie avec son wallet, puis confirme) et suivi de chaque personne. */
import { thumb } from "@/lib/thumb";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { EARNING_LEVELS, LAST_LEVEL, PAY_FROM_USD } from "@/lib/earning-levels";

type Who = { name?: string | null; username?: string | null; avatar?: string | null };
type Person = Who & { wallet: string; level: number; base: number; earned_usd: number | string; tokens_usd: number | string; markets_usd: number | string; referral_usd: number | string; updated_at: string; due: number[]; paid_usd: number };
type Claim = Who & { id: string; wallet: string; levels: number[]; amount_usd: number | string; has_gift: boolean; coin: "usdc" | "usdt"; status: "review" | "ready" | "paid" | "rejected"; earned_usd: number | string; paid_tx: string | null; reason: string | null; created_at: string };
const LABEL = { review: "Needs your approval", ready: "To pay", paid: "Paid", rejected: "Rejected" } as const;
const money = (v: number | string) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function AdminLevels() {
  const [rows, setRows] = useState<Claim[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [q, setQ] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [tx, setTx] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => fetch("/api/admin/levels", { cache: "no-store" }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setRows(j.claims); setPeople(j.people ?? []); }).catch((e) => { toast.error((e as Error).message); setRows([]); });
  // Les gains de tout le monde sont relus par paquets de 30 à l'ouverture
  useEffect(() => {
    let off = false;
    (async () => {
      await load();
      for (let i = 0, prev = Infinity; i < 40 && !off; i++) {
        const r = await fetch("/api/admin/levels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "refresh" }) }).catch(() => null);
        const j = r?.ok ? ((await r.json()) as { left: number }) : null;
        if (!j || off) break;
        setLeft(j.left);
        if (!j.left || j.left >= prev) break;
        prev = j.left;
      }
      if (!off) { setLeft(null); await load(); }
    })();
    return () => { off = true; };
  }, []);

  async function act(c: Claim, action: "approve" | "reject" | "paid") {
    let reason: string | undefined;
    if (action === "approve" && !confirm(`Approve $${money(c.amount_usd)} for ${c.wallet}?`)) return;
    if (action === "reject") { const r = prompt("Reason (the person sees it):"); if (r === null) return; reason = r; }
    setBusy(c.id);
    const r = await fetch("/api/admin/levels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, action, reason, paid_tx: tx[c.id] }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) toast.success("Done"); else toast.error(j.error ?? "Error");
    setBusy(null);
    void load();
  }

  const open = (rows ?? []).filter((r) => r.status === "review" || r.status === "ready"), done = (rows ?? []).filter((r) => r.status === "paid" || r.status === "rejected");
  const face = (w: Who & { wallet: string }) => (
    <Link href={`/profile/${w.wallet}`} className="flex min-w-0 items-center gap-2.5 hover:underline">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumb(w.avatar || "/omdot-icon.png", 32)} alt="" className="size-8 shrink-0 rounded-full bg-muted object-cover" />
      <span className="truncate font-semibold">{w.name || (w.username ? `@${w.username}` : `${w.wallet.slice(0, 6)}…${w.wallet.slice(-4)}`)}</span>
    </Link>
  );
  const find = q.trim().toLowerCase();
  const list = people.filter((p) => !find || [p.wallet, p.name, p.username].some((v) => v?.toLowerCase().includes(find)));
  const person = (p: Person) => {
    const next = p.level < LAST_LEVEL ? EARNING_LEVELS[p.level + 1] : null, from = p.level < 0 ? 0 : EARNING_LEVELS[p.level].min, e = Number(p.earned_usd);
    const pct = next ? Math.max(0, Math.min(100, Math.floor(((e - from) / (next.min - from)) * 100))) : 100;
    const due = p.due.reduce((a, i) => a + EARNING_LEVELS[i].reward, 0), asked = open.some((c) => c.wallet === p.wallet);
    return (
      <div key={p.wallet} className="border-t border-border py-4 first:border-0">
        <div className="flex items-center justify-between gap-3">{face(p)}<p className="shrink-0 font-bold">${money(e)}</p></div>
        <div className="mt-2 flex items-center gap-2.5 text-xs font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/levels/${Math.max(0, p.level)}.webp`} alt="" className={`size-8 ${p.level < 0 ? "opacity-40 grayscale" : ""}`} />
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-foreground" style={{ width: `${pct}%` }} /></span>
          <span>{pct}%</span>
        </div>
        <p className="mt-1.5 text-sm">{p.level < 0 ? "No level yet" : EARNING_LEVELS[p.level].name}{next && <span className="text-muted-foreground"> · ${money(next.min - e)} left for {next.name}</span>}</p>
        <p className="text-xs text-muted-foreground">Tokens ${money(p.tokens_usd)} · Markets ${money(p.markets_usd)} · Referrals ${money(p.referral_usd)} · Bonuses paid ${money(p.paid_usd)}</p>
        {asked ? <p className="mt-1 text-sm font-semibold">Bonus request above</p> : p.due.length > 0 && <p className="mt-1 text-sm font-semibold">Bonus reached: ${money(due)}{p.due.includes(LAST_LEVEL) && " + apartment"}<span className="font-normal text-muted-foreground"> · {due >= PAY_FROM_USD ? "waiting for the person to choose USDC or USDT" : `adds up until $${PAY_FROM_USD}`}</span></p>}
      </div>
    );
  };
  const line = (c: Claim) => (
    <div key={c.id} className="border-t border-border py-4 first:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-bold">{money(c.amount_usd)} {c.coin.toUpperCase()}{c.has_gift && " + apartment"}</p>
        <p className="text-sm font-semibold text-muted-foreground">{LABEL[c.status]}</p>
      </div>
      <div className="mt-2">{face(c)}</div>
      <button className="mt-1 block max-w-full truncate font-mono text-xs text-muted-foreground" onClick={() => { void navigator.clipboard.writeText(c.wallet).then(() => toast.success("Address copied")); }}>{c.wallet}</button>
      <p className="mt-1 text-sm">{c.levels.map((i) => EARNING_LEVELS[i]?.name).join(", ")}</p>
      <p className="text-xs text-muted-foreground">Earned on OM: ${money(c.earned_usd)} · {new Date(c.created_at).toLocaleString("en-US")} · pay on {c.wallet.startsWith("0x") ? "Arc" : "Solana"}</p>
      {c.paid_tx && <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{c.paid_tx}</p>}
      {c.reason && <p className="mt-1 text-sm text-muted-foreground">{c.reason}</p>}
      {(c.status === "review" || c.status === "ready") && (
        <div className="mt-3 flex flex-wrap gap-2">
          {c.status === "review" ? <button disabled={busy === c.id} onClick={() => act(c, "approve")} className="h-10 rounded-xl bg-foreground px-4 text-sm font-bold text-background disabled:opacity-50">Approve</button> : (
            <>
              <input value={tx[c.id] ?? ""} onChange={(e) => setTx({ ...tx, [c.id]: e.target.value })} placeholder="Payment transaction" className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none" />
              <button disabled={busy === c.id || !tx[c.id]?.trim()} onClick={() => act(c, "paid")} className="h-10 rounded-xl bg-foreground px-4 text-sm font-bold text-background disabled:opacity-50">Mark as paid</button>
            </>
          )}
          <button disabled={busy === c.id} onClick={() => act(c, "reject")} className="h-10 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-50">Reject</button>
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-8">
      <div><h1 className="text-xl font-bold">Levels</h1><p className="mt-1 text-sm text-muted-foreground">Send the exact amount from your own wallet, then paste the transaction. From $1,000, approve first.</p></div>
      <section><h2 className="font-bold">Bonuses to pay{open.length > 0 && ` (${open.length})`}</h2>{rows === null ? <p className="text-sm text-muted-foreground">Loading…</p> : open.length ? open.map(line) : <p className="mt-2 text-sm text-muted-foreground">Nothing to pay.</p>}</section>
      <section>
        <h2 className="font-bold">Everyone&apos;s progress ({people.length})</h2>
        {left !== null && <p className="mt-1 text-xs text-muted-foreground">Checking the earnings, {left} left…</p>}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, @username or wallet" className="mt-3 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none" />
        <div className="mt-2">{list.slice(0, 200).map(person)}</div>
        {list.length > 200 && <p className="text-sm text-muted-foreground">Showing the first 200. Use the search to find someone.</p>}
      </section>
      {done.length > 0 && <section><h2 className="font-bold">History</h2>{done.map(line)}</section>}
    </div>
  );
}
