"use client";
/** Admin : récompenses du hackathon. Montants fixés automatiquement ; l'admin vérifie, envoie les USDC, puis note « payé ». */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Mirage } from "@/components/shared/mirage";

type Reward = { project_id: string; amount_usd: number; volume_usd: number; team_wallet: string; team_usd: number; voters: Record<string, number>; earned_at: string; paid_at: string | null; paid_note: string | null; hackathon_projects: { name: string; status: string } | null };
const usd = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdminHackathonRewards() {
  const [rows, setRows] = useState<Reward[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/admin/hackathon-rewards").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => { setRows(j.rewards ?? []); setFailed(false); }).catch(() => { setRows([]); setFailed(true); });
  }, []);
  useEffect(() => { load(); }, [load]);

  async function mark(projectId: string, paid: boolean) {
    setBusy(true);
    const r = await fetch("/api/admin/hackathon-rewards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, paid, note }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(j.error ?? "Failed"); return; }
    setNote(""); load();
  }
  const copy = (r: Reward) => {
    const lines = [[r.team_wallet, r.team_usd], ...Object.entries(r.voters ?? {})].map(([w, v]) => `${w},${Number(v).toFixed(2)}`).join("\n");
    void navigator.clipboard.writeText(lines).then(() => toast.success("List copied"), () => toast.error("Could not copy"));
  };

  return (
    <div className="rounded-[24px] border border-border">
      <div className="border-b border-border px-4 py-3">
        <p className="text-[15px] font-bold">Hackathon rewards</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">Half of the fees of a graduated, healthy project. The amount is set automatically. Check the project, send the USDC yourself, then mark it as paid: this page moves no money.</p>
      </div>
      {rows === null ? <div className="flex justify-center py-8"><Mirage className="size-5" /></div>
        : failed ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">Could not load the rewards.</p>
        : rows.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">No project has earned a reward yet.</p>
        : rows.map((r) => (
          <div key={r.project_id} className="border-b border-border px-4 py-3 last:border-0">
            <button onClick={() => { setOpen(open === r.project_id ? null : r.project_id); setNote(""); }} className="flex w-full items-center gap-3 text-left">
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-bold">{r.hackathon_projects?.name ?? "Project"}{r.hackathon_projects?.status === "excluded" ? " (removed)" : ""}</span>
                <span className="block text-[12px] text-muted-foreground">{r.paid_at ? `Paid ${new Date(r.paid_at).toLocaleDateString()}` : "To pay"} · {usd(r.volume_usd)} of volume</span></span>
              <span className="num text-[16px] font-bold">{usd(r.amount_usd)}</span>
            </button>
            {open === r.project_id && (
              <div className="mt-3 space-y-2 text-[13px]">
                <p className="break-all">Team: {usd(r.team_usd)} to {r.team_wallet}</p>
                <p>Voters: {Object.keys(r.voters ?? {}).length}, {usd(Object.values(r.voters ?? {}).reduce((n, v) => n + Number(v), 0))} in total</p>
                {r.paid_note && <p className="break-all text-muted-foreground">{r.paid_note}</p>}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button onClick={() => copy(r)} className="h-11 rounded-xl border border-border px-4 font-bold">Copy the payment list</button>
                  {!r.paid_at && <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transaction link (optional)" className="h-11 rounded-xl border border-border bg-background px-3 text-[16px] outline-none sm:flex-1 sm:text-sm" />}
                  <button onClick={() => mark(r.project_id, !r.paid_at)} disabled={busy} className={`h-11 rounded-xl px-5 font-bold disabled:opacity-40 ${r.paid_at ? "border border-border" : "bg-foreground text-background"}`}>{r.paid_at ? "Undo paid" : "Mark as paid"}</button>
                </div>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
