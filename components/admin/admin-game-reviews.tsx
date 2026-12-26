"use client";

/** Admin > Games : avis des joueurs, à cacher ou supprimer. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

type Row = { id: string; game: string; wallet: string; rating: number; body: string; hidden: boolean; updated_at: string };

export function AdminGameReviews({ names }: { names: Record<string, string> }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/game-reviews", { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) { setRows(j.reviews); setErr(null); } else setErr(j?.error ?? "Could not load the reviews");
  }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (id: string, action: "hide" | "show" | "delete") => {
    setBusy(id);
    const r = await fetch("/api/admin/game-reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) }).catch(() => null);
    setBusy(null); setSure(null);
    if (!r?.ok) toast.error("It did not work, try again");
    await load();
  };
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Player reviews{rows ? ` (${rows.length})` : ""}</h2>
      {err && <p className="text-sm font-semibold text-down">{err}</p>}
      {rows?.length === 0 && <p className="py-2 text-sm text-muted-foreground">No review yet.</p>}
      <ul className="divide-y divide-border">
        {rows?.map((r) => (
          <li key={r.id} className="py-3">
            <p className="text-[13px] text-muted-foreground"><b className="text-foreground">{r.rating}/5 · {names[r.game] ?? r.game}</b> · <Link href={`/admin/wallets/${r.wallet}`} className="font-mono hover:underline">{r.wallet.slice(0, 6)}…{r.wallet.slice(-4)}</Link> · {new Date(r.updated_at).toLocaleDateString("en-US")}{r.hidden ? " · Hidden" : ""}</p>
            <p className={`mt-1 whitespace-pre-wrap text-[15px] [overflow-wrap:anywhere] ${r.hidden ? "text-muted-foreground" : ""}`}>{r.body}</p>
            <p className="mt-2 flex gap-4 text-sm font-bold">
              <button disabled={busy === r.id} onClick={() => void act(r.id, r.hidden ? "show" : "hide")}>{r.hidden ? "Show" : "Hide"}</button>
              {sure === r.id
                ? <><button disabled={busy === r.id} className="text-down" onClick={() => void act(r.id, "delete")}>Delete for good</button><button onClick={() => setSure(null)}>Keep</button></>
                : <button className="text-down" onClick={() => setSure(r.id)}>Delete</button>}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
