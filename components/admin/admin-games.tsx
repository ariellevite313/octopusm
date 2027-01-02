"use client";

/** Admin : jeux de la page Gaming. Tout se change ici, sans redéployer le site. */
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminGameReviews } from "@/components/admin/admin-game-reviews";
import type { Game, GameInput } from "@/lib/games";

const PLACE = { top: "Big image at the top", main: "Game list" } as const;
const STATUS = { live: "Live", soon: "Coming soon", hidden: "Hidden" } as const;
const EMPTY: GameInput = { name: "", description: "", category: "", image: null, url: "", place: "main", status: "live" };
const field = "h-11 w-full rounded-xl border border-border bg-background px-3 text-[15px] text-foreground outline-none focus:border-foreground";

export function AdminGames() {
  const [games, setGames] = useState<Game[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<(GameInput & { id?: string }) | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/games", { cache: "no-store" }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok) { setGames(j.games); setErr(null); } else setErr(j?.error ?? "Could not load the games");
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (body: object, done?: string) => {
    setBusy(true);
    const r = await fetch("/api/admin/games", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast.error(j?.error ?? "It did not work, try again"); return false; }
    if (done) toast.success(done);
    await load();
    return true;
  };
  const save = async () => { if (edit && await post({ action: "save", ...edit }, "Saved")) setEdit(null); };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/admin/upload-image", { method: "POST", body: fd }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (r?.ok) setEdit((e) => e && { ...e, image: j.url }); else toast.error(j?.error ?? "The image was not sent");
  };
  const move = (list: Game[], i: number, d: -1 | 1) => {
    const ids = list.map((g) => g.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    void post({ action: "order", ids });
  };
  const icon = "flex size-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-25";

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Games</h1>
          <p className="text-sm text-muted-foreground">The Gaming page updates right away, no deployment needed. New Sefaco games arrive on their own; once you edit one here, your version is kept.</p>
        </div>
        <button onClick={() => setEdit({ ...EMPTY })} className="flex shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 py-2.5 text-sm font-bold text-background"><Plus className="size-4" />Add a game</button>
      </div>
      {err && <p className="text-sm font-semibold text-down">{err}</p>}

      {edit && (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-lg font-bold">{edit.id ? "Edit the game" : "New game"}</p>
          <label className="flex cursor-pointer items-center gap-3">
            {edit.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={edit.image} alt="" className="h-20 w-auto max-w-40 rounded-xl object-contain" />
              : <span className="flex h-20 w-40 items-center justify-center rounded-xl bg-muted text-muted-foreground"><ImagePlus className="size-6" /></span>}
            <span className="text-sm font-semibold">{edit.image ? "Change the image" : "Add an image"}<span className="block font-normal text-muted-foreground">Any shape, shown whole. 2 MB max.</span></span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
          </label>
          <input className={field} aria-label="Name" placeholder="Name" maxLength={60} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <input className={field} aria-label="Description" placeholder="Short description" maxLength={160} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          <input className={field} aria-label="Category" placeholder="Category (Racing, Adventure, 3D…)" maxLength={30} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} />
          <input className={field} aria-label="Link" placeholder="Link https://sefaco.xyz/… (optional if coming soon)" inputMode="url" value={edit.url ?? ""} onChange={(e) => setEdit({ ...edit, url: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <select className={field} aria-label="Place" value={edit.place} onChange={(e) => setEdit({ ...edit, place: e.target.value as Game["place"] })}>{Object.entries(PLACE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select className={field} aria-label="Status" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Game["status"] })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-full bg-foreground px-5 py-2.5 text-sm font-bold text-background disabled:opacity-50">Save</button>
            <button type="button" onClick={() => setEdit(null)} className="rounded-full border border-border px-5 py-2.5 text-sm font-bold">Cancel</button>
          </div>
        </form>
      )}

      {!games && !err && <p className="text-sm text-muted-foreground">Loading…</p>}
      {games && (Object.keys(PLACE) as Game["place"][]).map((place) => {
        const list = games.filter((g) => g.place === place);
        return (
          <section key={place}>
            <h2 className="mb-1 text-lg font-semibold">{PLACE[place]} ({list.length})</h2>
            {place === "top" && list.length > 1 && <p className="text-sm text-muted-foreground">Only the first visible one is shown.</p>}
            {!list.length && <p className="py-2 text-sm text-muted-foreground">Nothing here.</p>}
            <ul className="divide-y divide-border">
              {list.map((g, i) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                  {g.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={g.image} alt="" className={`h-11 shrink-0 rounded-lg object-contain w-20 ${g.status === "hidden" ? "opacity-40" : ""}`} />
                    : <span className="h-11 w-20 shrink-0 rounded-lg bg-muted" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{g.name}</p>
                    <p className="text-[13px] text-muted-foreground"><b className={g.status === "live" ? "text-up" : "text-foreground"}>{STATUS[g.status]}</b> · {g.plays.toLocaleString("en-US")} plays</p>
                  </div>
                  <div className="ml-auto flex">
                    <button className={icon} aria-label="Move up" disabled={busy || i === 0} onClick={() => move(list, i, -1)}><ArrowUp className="size-4" /></button>
                    <button className={icon} aria-label="Move down" disabled={busy || i === list.length - 1} onClick={() => move(list, i, 1)}><ArrowDown className="size-4" /></button>
                    <button className={icon} aria-label="Edit" onClick={() => { setEdit({ id: g.id, name: g.name, description: g.description, category: g.category, image: g.image, url: g.url, place: g.place, status: g.status }); scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="size-4" /></button>
                    <button className={icon} aria-label="Delete" onClick={() => setSure(sure === g.id ? null : g.id)}><Trash2 className="size-4" /></button>
                  </div>
                  {sure === g.id && (
                    <p className="flex w-full items-center gap-3 text-sm">Delete for good? You can also set it to Hidden.
                      <button disabled={busy} className="font-bold text-down" onClick={() => { void post({ action: "delete", id: g.id }, "Deleted"); setSure(null); }}>Delete</button>
                      <button className="font-bold" onClick={() => setSure(null)}>Keep</button>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {games && <AdminGameReviews names={Object.fromEntries(games.map((g) => [g.id, g.name]))} />}
    </div>
  );
}
