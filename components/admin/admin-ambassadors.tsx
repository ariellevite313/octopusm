"use client";

/** Admin : candidatures ambassadeur, validation (AMBASSADOR_MAX places), retrait. */
import { thumb } from "@/lib/thumb";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AMBASSADOR_GRADES, AMBASSADOR_MAX, ambassadorSession, earningsToReach } from "@/lib/ambassadors";

type App = {
  wallet: string; x_handle: string | null; telegram: string | null; other_links: string | null; followers: number; country: string | null; language: string | null;
  crypto_since: string | null; communities: string | null; events: string | null; content_links: string | null; other_programs: string | null;
  motivation: string | null; target_month: number | null; status: string; created_at: string;
};
type Amb = { wallet: string; active: boolean; community_id: string | null; approved_at: string; last_referral?: string | null; ends_on?: string | null; permanent?: boolean; name?: string | null; username?: string | null; avatar?: string | null };

const short = (w: string) => `${w.slice(0, 6)}…${w.slice(-4)}`;

export function AdminAmbassadors() {
  const [apps, setApps] = useState<App[]>([]);
  const [ambs, setAmbs] = useState<Amb[]>([]);
  const [max, setMax] = useState(AMBASSADOR_MAX);
  const [community, setCommunity] = useState<Record<string, string>>({});
  const [until, setUntil] = useState(""), [results, setResults] = useState("");
  const toLocal = (iso: string | null | undefined) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

  const load = () => fetch("/api/admin/ambassadors", { cache: "no-store" }).then((r) => r.json()).then((j) => { setApps(j.applications ?? []); setAmbs(j.ambassadors ?? []); setMax(j.max ?? AMBASSADOR_MAX); setCall(j.settings ?? null); setUntil(toLocal(j.settings?.apply_until)); setResults(toLocal(j.settings?.results_at)); }).catch(() => {});
  useEffect(() => { load(); }, []);

  async function act(wallet: string, action: "approve" | "reject" | "remove" | "permanent" | "not_permanent") {
    if ((action === "remove" || action === "reject") && !confirm(action === "remove" ? "Remove this ambassador?" : "Reject this application?")) return;
    const r = await fetch("/api/admin/ambassadors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet, action, community: community[wallet] || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "Error"); return; }
    toast.success("Done");
    load();
  }

  const [places, setPlaces] = useState("5"), [days, setDays] = useState("14"), [busy, setBusy] = useState(false);
  const [call, setCall] = useState<{ opens_at: string | null; apply_until: string | null; places: number } | null>(null);
  const session = ambassadorSession(call?.apply_until, Date.now(), call?.opens_at);
  async function callAction(action: "open_call" | "close_call") {
    if (!confirm(action === "close_call" ? "Close the applications now?" : `Open a new call now: ${places} places, ${days} days? It is visible on the Ambassadors page at once.`)) return;
    setBusy(true);
    const r = await fetch("/api/admin/ambassadors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, places: Number(places), days: Number(days) }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(j.error ?? "Error"); return; }
    toast.success(action === "close_call" ? "Applications closed" : "New call is open");
    load();
  }
  async function saveSettings() {
    const r = await fetch("/api/admin/ambassadors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", apply_until: until ? new Date(until).toISOString() : null, results_at: results ? new Date(results).toISOString() : null }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "Error"); return; }
    toast.success("Session saved");
  }
  const active = ambs.filter((a) => a.active);
  const former = ambs.filter((a) => !a.active);
  const [adding, setAdding] = useState(""), [addCommunity, setAddCommunity] = useState("");
  async function add() {
    const who = adding.trim();
    if (!who) return;
    const r = await fetch("/api/admin/ambassadors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallet: who, action: "approve", community: addCommunity.trim() || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "Error"); return; }
    toast.success("Ambassador added: the badge is now on their profile");
    setAdding(""); setAddCommunity("");
    load();
  }
  const who = (a: Amb) => (
    <Link href={a.username ? `/@${a.username}` : `/profile/${a.wallet}`} className="flex min-w-0 items-center gap-2.5 hover:underline">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumb(a.avatar || "/omdot-icon.png", 36)} alt="" className="size-9 shrink-0 rounded-full bg-muted object-cover" />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{a.name ?? short(a.wallet)}</span>
        <span className="block truncate text-xs text-muted-foreground">{a.username ? `@${a.username}` : short(a.wallet)}</span>
      </span>
    </Link>
  );
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold">Ambassadors</h1>
        <p className="mt-1 text-sm text-muted-foreground">{active.length} / {max} places taken. An ambassador earns 30% to 50% of the platform fee on their referrals depending on their grade (10% for others), and their referrals get 200 OMERO and join the chosen community.</p>
      </div>
      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-bold">Grades</h2>
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="grid grid-cols-4 gap-2 bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground"><span>Grade</span><span>Share of fees</span><span>Referral volume</span><span>Earned (est.)</span></div>
          {AMBASSADOR_GRADES.map((g) => (
            <div key={g.key} className="grid grid-cols-4 gap-2 border-t border-border px-3 py-2">
              <span className="font-semibold">{g.name}</span><span>{g.pct}%</span><span>{g.minVolume ? `$${g.minVolume.toLocaleString("en-US")}` : "Start"}</span><span>{g.minVolume ? `about $${earningsToReach(g).toLocaleString("en-US")}` : "-"}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Earned is an estimate with a 0.5% platform fee. The grade itself is decided by the volume of the referrals.</p>
      </section>
      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="font-bold">New call for ambassadors</h2>
        <p className="mb-3 mt-1 text-muted-foreground">
          {session.state === "open" ? `A call is open${session.until ? ` until ${new Date(session.until).toLocaleString()}` : ""}. ${Math.max(0, max - active.length)} places left.` : session.state === "soon" ? "The next call is not open yet." : "No call is open."}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">Places<input inputMode="numeric" value={places} onChange={(e) => setPlaces(e.target.value.replace(/\D/g, "").slice(0, 3))} className="h-10 w-24 rounded-xl border border-border bg-transparent px-3" /></label>
          <label className="grid gap-1">Open for (days)<input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} className="h-10 w-28 rounded-xl border border-border bg-transparent px-3" /></label>
          <button onClick={() => callAction("open_call")} disabled={busy || !Number(places) || !Number(days)} className="h-10 rounded-xl bg-foreground px-5 font-bold text-background disabled:opacity-40">Launch a new call</button>
          {session.state === "open" && <button onClick={() => callAction("close_call")} disabled={busy} className="h-10 rounded-xl border border-border px-5 font-bold disabled:opacity-40">Close now</button>}
        </div>
        <p className="mt-2 text-muted-foreground">It opens at once. The places are added to the {active.length} active ambassadors.</p>
      </section>
      <section className="rounded-2xl border border-border p-4 text-sm">
        <h2 className="mb-2 font-bold">Dates of the call</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">Apply until<input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className="h-9 rounded-xl border border-border bg-transparent px-3" /></label>
          <label className="grid gap-1">Results on<input type="datetime-local" value={results} onChange={(e) => setResults(e.target.value)} className="h-9 rounded-xl border border-border bg-transparent px-3" /></label>
          <button onClick={saveSettings} className="h-9 rounded-xl bg-foreground px-4 font-bold text-background">Save</button>
        </div>
        <p className="mt-2 text-muted-foreground">The form closes by itself at the deadline. Change a date here without launching a new call.</p>
      </section>
      <section>
        <h2 className="mb-2 font-bold">Applications</h2>
        <div className="space-y-3">
          {apps.filter((a) => a.status === "pending" || a.status === "rejected").map((a) => (
            <div key={a.wallet} className="rounded-2xl border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/profile/${a.wallet}`} className="font-mono font-semibold hover:underline">{short(a.wallet)}</Link>
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{a.status}</span>
                {a.x_handle && <a href={`https://x.com/${a.x_handle}`} target="_blank" rel="noreferrer" className="hover:underline">@{a.x_handle}</a>}
                {a.telegram && <span>TG: {a.telegram}</span>}
                <span>{a.followers.toLocaleString()} followers</span>
                {a.country && <span>· {a.country}</span>}{a.language && <span>· {a.language}</span>}
              </div>
              <dl className="mt-2 grid gap-1 text-muted-foreground">
                {([["Other links", a.other_links], ["In crypto since", a.crypto_since], ["Communities", a.communities], ["Events", a.events], ["Content", a.content_links], ["Other programs", a.other_programs], ["Plan", a.motivation], ["Target / month", a.target_month ? String(a.target_month) : null]] as [string, string | null][])
                  .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="inline font-semibold text-foreground">{k}: </dt><dd className="inline whitespace-pre-line break-words">{v}</dd></div>)}
              </dl>
              {a.status === "pending" && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input value={community[a.wallet] ?? ""} onChange={(e) => setCommunity({ ...community, [a.wallet]: e.target.value })} placeholder="Community address (optional)" className="h-9 rounded-xl border border-border bg-transparent px-3 text-sm" />
                  <button onClick={() => act(a.wallet, "approve")} className="h-9 rounded-xl bg-foreground px-4 font-bold text-background">Approve</button>
                  <button onClick={() => act(a.wallet, "reject")} className="h-9 rounded-xl border border-border px-4 font-bold">Reject</button>
                </div>
              )}
            </div>
          ))}
          {!apps.some((a) => a.status === "pending" || a.status === "rejected") && <p className="text-sm text-muted-foreground">No application.</p>}
        </div>
      </section>
      <section>
        <h2 className="mb-2 font-bold">Add an ambassador</h2>
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border p-4 text-sm">
          <input value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="@username or wallet address" className="h-10 min-w-[220px] flex-1 rounded-xl border border-border bg-transparent px-3" />
          <input value={addCommunity} onChange={(e) => setAddCommunity(e.target.value)} placeholder="Community address (optional)" className="h-10 rounded-xl border border-border bg-transparent px-3" />
          <button onClick={add} disabled={!adding.trim() || active.length >= max} className="h-10 rounded-xl bg-foreground px-4 font-bold text-background disabled:opacity-40">Add</button>
          <p className="w-full text-muted-foreground">No application needed. The &quot;Ambassador at OMdotfun&quot; line appears on their profile at once.</p>
        </div>
      </section>
      <section>
        <h2 className="mb-2 font-bold">Active ambassadors ({active.length} / {max})</h2>
        <p className="mb-2 text-sm text-muted-foreground">No new person for 2 months: the status stops by itself, after a warning 14 days before. This never applies to permanent ambassadors.</p>
        <div className="divide-y divide-border rounded-2xl border border-border">
          {active.map((a) => (
            <div key={a.wallet} className="flex items-center gap-3 p-3 text-sm">
              {who(a)}
              <span className="ml-auto shrink-0 text-right text-xs text-muted-foreground">
                <span className="block">{a.last_referral ? `Last person: ${new Date(a.last_referral).toLocaleDateString()}` : "Nobody yet"}</span>
                {a.permanent && <span className="block font-bold text-foreground">Permanent</span>}
                {a.ends_on && <span className={`block ${Date.parse(a.ends_on) - Date.now() < 14 * 86_400_000 ? "font-bold text-down" : ""}`}>Stops on {new Date(a.ends_on).toLocaleDateString()}</span>}
              </span>
              <button onClick={() => act(a.wallet, a.permanent ? "not_permanent" : "permanent")} className="h-8 shrink-0 rounded-xl border border-border px-3 font-bold hover:bg-muted">{a.permanent ? "Undo permanent" : "Make permanent"}</button>
              <button onClick={() => act(a.wallet, "remove")} className="h-8 shrink-0 rounded-xl border border-down/40 px-3 font-bold text-down hover:bg-down/10">Remove</button>
            </div>
          ))}
          {!active.length && <p className="p-3 text-sm text-muted-foreground">No ambassador yet.</p>}
        </div>
      </section>
      {former.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold">Former ambassadors</h2>
          <div className="divide-y divide-border rounded-2xl border border-border">
            {former.map((a) => (
              <div key={a.wallet} className="flex items-center gap-3 p-3 text-sm opacity-80">
                {who(a)}
                <button onClick={() => act(a.wallet, "approve")} disabled={active.length >= max} className="ml-auto h-8 shrink-0 rounded-xl border border-border px-3 font-bold disabled:opacity-40">Add back</button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
