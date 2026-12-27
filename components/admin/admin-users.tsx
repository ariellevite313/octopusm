"use client";

/** Admin : base de tous les utilisateurs connectés. Recherche par adresse, @identifiant, nom, compte X ou GitHub. */
import { thumb } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Search, X } from "lucide-react";
import { toast } from "sonner";
import { EARNING_LEVELS } from "@/lib/earning-levels";
import { searchTerm, USERS_PER_PAGE, type AdminUser, type UserFilter, type UserSort } from "@/lib/admin-user-search";

const FILTERS: [UserFilter, string][] = [["all", "Everyone"], ["active", "Active 24 h"], ["new", "New 7 days"], ["named", "With username"], ["admins", "Admins"], ["banned", "Banned"], ["ai", "AI wallets"]];
const SORTS: [UserSort, string][] = [["seen", "Last seen"], ["newest", "Newest"], ["connections", "Most connections"]];
const n = (v: number | null) => (v ?? 0).toLocaleString("en-US");
const date = (v: string | null) => (v ? new Date(v).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "-");
function ago(v: string | null) {
  if (!v) return "never";
  const s = Math.max(0, (Date.now() - Date.parse(v)) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
}

export function AdminUsers() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [sort, setSort] = useState<UserSort>("seen");
  const [page, setPage] = useState(0);
  const [d, setD] = useState<{ users: AdminUser[]; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const seq = useRef(0);

  useEffect(() => {
    const id = ++seq.current;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/admin/users?${new URLSearchParams({ q, filter, sort, page: String(page) })}`, { cache: "no-store" });
        const j = await r.json();
        if (id !== seq.current) return;
        if (!r.ok) throw new Error(j.error ?? "Error");
        setD(j); setErr(null);
      } catch (e) { if (id === seq.current) setErr((e as Error).message); }
      if (id === seq.current) setBusy(false);
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, filter, sort, page]);

  const pages = Math.max(1, Math.ceil((d?.total ?? 0) / USERS_PER_PAGE));
  const chip = (on: boolean) => `h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ${on ? "bg-foreground text-background" : "border border-border text-muted-foreground hover:text-foreground"}`;
  // Une seule réponse : Entrée ouvre directement la fiche
  const open = () => { if (!busy && d?.users.length === 1) router.push(`/admin/wallets/${d.users[0].address}`); };

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} onKeyDown={(e) => { if (e.key === "Enter") open(); }} autoComplete="off" spellCheck={false} autoCapitalize="none"
          placeholder="Address, @username, name, X or GitHub" aria-label="Search a user" style={{ paddingLeft: 46, paddingRight: 46 }} className="h-13 w-full rounded-full border border-border bg-background text-base outline-none focus:border-foreground" />
        {q && <button aria-label="Clear" onClick={() => { setQ(""); setPage(0); }} className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center text-muted-foreground"><X className="size-4" /></button>}
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">{FILTERS.map(([k, l]) => <button key={k} onClick={() => { setFilter(k); setPage(0); }} className={chip(filter === k)}>{l}</button>)}</div>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm">
        <p className="font-semibold">{d ? `${n(d.total)} ${d.total === 1 ? "user" : "users"}${searchTerm(q) ? ` for “${searchTerm(q)}”` : ""}` : "Loading…"}</p>
        <select value={sort} onChange={(e) => { setSort(e.target.value as UserSort); setPage(0); }} aria-label="Sort" className="h-9 rounded-full border border-border bg-background px-3 text-[13px] font-semibold">{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {err && <p className="mt-4 text-sm font-semibold text-down">{err}</p>}

      <div className={`mt-2 transition-opacity ${busy && d ? "opacity-50" : ""}`}>
        {d?.users.map((u) => (
          <div key={u.address} className="flex items-start gap-3 border-t border-border py-3.5 first:border-0">
            <Link href={`/admin/wallets/${u.address}`} className="flex min-w-0 flex-1 items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(u.avatar_src || "/omdot-icon.png", 44)} alt="" className="size-11 shrink-0 rounded-full bg-muted object-cover" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-bold">{u.display_name || u.username || "No name"}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {u.level >= 0 && <img src={`/levels/${u.level}.webp`} alt={EARNING_LEVELS[u.level]?.name ?? ""} className="size-5 shrink-0" />}
                  {u.role === "admin" && <span className="shrink-0 text-xs font-bold text-orange-500">Admin</span>}
                  {u.banned && <span className="shrink-0 text-xs font-bold text-down">Banned</span>}
                  {u.ai_owner && <span className="shrink-0 text-xs font-bold text-muted-foreground">AI</span>}
                </span>
                <span className="block truncate text-[13px] text-muted-foreground">{[u.username && `@${u.username}`, u.twitter_handle && `X: @${u.twitter_handle.replace(/^@/, "")}`, u.github_handle && `GitHub: ${u.github_handle}`].filter(Boolean).join(" · ") || "No username"}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">{u.address}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground"><b className="font-semibold text-foreground">Seen {ago(u.last_connected_at)}</b> · joined {date(u.first_connected_at)} · {n(u.connection_count)} connections · {n(u.omero)} Omero</span>
              </span>
            </Link>
            <button aria-label="Copy address" onClick={() => { void navigator.clipboard.writeText(u.address).then(() => toast.success("Address copied")); }} className="flex size-10 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"><Copy className="size-4" /></button>
          </div>
        ))}
        {d && !d.users.length && !busy && <p className="py-12 text-center text-sm text-muted-foreground">No user found. Try a part of the address or the username.</p>}
      </div>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm font-semibold">
          <button disabled={page === 0 || busy} onClick={() => setPage(page - 1)} className="h-10 rounded-full border border-border px-4 disabled:opacity-40">Previous</button>
          <span>{page + 1} / {n(pages)}</span>
          <button disabled={page >= pages - 1 || busy} onClick={() => setPage(page + 1)} className="h-10 rounded-full border border-border px-4 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
