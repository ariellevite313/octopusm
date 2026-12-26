"use client";

/** Avis et critiques des joueurs, pour améliorer les jeux. Un avis par jeu et par compte, modifiable. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SquarePen, Star } from "lucide-react";
import { toast } from "sonner";
import { Mirage } from "@/components/shared/mirage";
import { ago } from "@/components/social/post-card";
import { useGames } from "@/components/gaming/game-bits";
import { useAuth } from "@/providers/auth-provider";
import { REVIEW_MAX } from "@/lib/games";
import { useT } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n-mark";
import { shortAddress } from "@/lib/format";

type Review = { id: string; game: string; wallet: string; name: string | null; avatar: string | null; rating: number; body: string; at: string };
type Data = { total: number; average: number | null; reviews: Review[]; mine: { game: string; rating: number; body: string }[] };

function Stars({ n, size = "size-3.5" }: { n: number; size?: string }) {
  const { tr } = useT();
  return <span role="img" aria-label={tr("{n} stars", { n })} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`${size} ${i <= Math.round(n) ? "fill-foreground text-foreground" : "text-muted-foreground/40"}`} />)}</span>;
}

export function GameReviews() {
  const { tr, lang } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const games = (useGames().data ?? []).filter((g) => g.status === "live" && g.place === "main");
  const { data, isError, refetch } = useQuery({
    queryKey: ["game-reviews", walletAddress ?? ""], staleTime: 30_000,
    queryFn: async () => { const r = await fetch("/api/games/reviews", { cache: "no-store" }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j as Data; },
  });
  const [write, setWrite] = useState(false);
  const [game, setGame] = useState("");
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const mine = data?.mine.find((m) => m.game === game);
  const nameOf = (id: string) => { const g = games.find((x) => x.id === id); return g ? tr(g.name) : null; };

  const pick = (id: string) => { const m = data?.mine.find((x) => x.game === id); setGame(id); setRating(m?.rating ?? 0); setBody(m?.body ?? ""); };
  const start = () => {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    if (!game && games[0]) pick(games[0].id);
    setWrite(true);
  };
  const send = async (method: "POST" | "DELETE") => {
    setBusy(true);
    const r = await fetch("/api/games/reviews", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, rating, body }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setBusy(false);
    if (!r?.ok) { toast.error(tr(j?.error ?? "It did not work, try again")); return; }
    toast.success(tr(method === "POST" ? "Thanks for your review" : "Your review is removed"));
    if (method === "DELETE") { setRating(0); setBody(""); }
    setWrite(false);
    void refetch();
  };
  if (!games.length) return null;
  const shown = all ? data?.reviews ?? [] : (data?.reviews ?? []).slice(0, 5);

  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold tracking-tight text-foreground">{tr("Player reviews")}</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{tr("Say what you like and what should be better in the games.")}</p>
        </div>
        {!!data?.total && data.average != null && (
          <p className="shrink-0 text-right">
            <span className="flex items-center justify-end gap-1.5"><b className="num text-[20px] leading-none text-foreground">{data.average.toLocaleString(LOCALES[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b><Star className="size-4 fill-foreground text-foreground" /></span>
            <span className="num mt-1 block text-[13px] text-muted-foreground">{data.total === 1 ? tr("1 review") : tr("{n} reviews", { n: data.total.toLocaleString(LOCALES[lang]) })}</span>
          </p>
        )}
      </div>

      {!write ? (
        <button onClick={start} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background transition-opacity hover:opacity-90"><SquarePen className="size-4" />{tr("Write a review")}</button>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void send("POST"); }} className="mt-3 rounded-[22px] border border-border bg-card p-4">
          <div role="group" aria-label={tr("Choose the game")} className="-mx-4 flex gap-2 overflow-x-auto scrollbar-none px-4">
            {games.map((g) => <button key={g.id} type="button" aria-pressed={g.id === game} onClick={() => pick(g.id)} className={`h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${g.id === game ? "bg-foreground text-background" : "bg-muted text-foreground"}`}>{tr(g.name)}</button>)}
          </div>
          <div className="mt-3 flex justify-center gap-1">
            {[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" onClick={() => setRating(i)} aria-label={tr("{n} stars", { n: i })} aria-pressed={rating === i} className="p-1.5"><Star className={`size-8 ${i <= rating ? "fill-foreground text-foreground" : "text-muted-foreground"}`} strokeWidth={1.6} /></button>)}
          </div>
          <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, REVIEW_MAX))} rows={4} aria-label={tr("Your review")} placeholder={tr("What do you like? What should be better?")}
            className="mt-2 w-full resize-none rounded-2xl bg-muted px-3.5 py-3 text-[16px] text-foreground outline-none placeholder:text-muted-foreground" />
          <p className="num mt-1 text-right text-[12px] text-muted-foreground">{body.length}/{REVIEW_MAX}</p>
          <div className="mt-2 flex gap-2">
            <button disabled={busy || !rating || body.trim().length < 3} className="flex h-11 flex-1 items-center justify-center rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">{busy ? <Mirage className="size-4" /> : mine ? tr("Update my review") : tr("Publish")}</button>
            <button type="button" onClick={() => setWrite(false)} className="h-11 rounded-full border border-border px-5 text-[15px] font-bold text-foreground">{tr("Cancel")}</button>
          </div>
          {mine && <button type="button" disabled={busy} onClick={() => void send("DELETE")} className="mt-3 w-full text-center text-[13px] font-semibold text-down">{tr("Remove my review")}</button>}
        </form>
      )}

      {isError ? <p className="mt-5 text-[14px] text-muted-foreground">{tr("Could not load the reviews, try again")}</p>
        : !data ? <div className="mt-6 flex justify-center"><Mirage className="size-5 text-muted-foreground" /></div>
        : !data.reviews.length ? <p className="mt-5 text-center text-[14px] text-muted-foreground">{tr("No review yet. Be the first to help improve the games.")}</p> : (
        <ul className="mt-3 divide-y divide-border">
          {shown.map((r) => (
            <li key={r.id} className="flex gap-3 py-4">
              {r.avatar
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={r.avatar} alt="" loading="lazy" className="size-10 shrink-0 rounded-full object-cover" />
                : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-[15px] font-bold text-foreground">{(r.name ?? r.wallet).slice(0, 1).toUpperCase()}</span>}
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-2"><b className="truncate text-[15px] text-foreground">{r.name ?? shortAddress(r.wallet)}</b><span className="shrink-0 text-[12px] text-muted-foreground">{ago(r.at, tr)}</span></p>
                <p className="mt-0.5 flex items-center gap-2 text-[13px] text-muted-foreground"><Stars n={r.rating} />{nameOf(r.game) && <span className="truncate">{nameOf(r.game)}</span>}</p>
                <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{r.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!all && (data?.reviews.length ?? 0) > 5 && <button onClick={() => setAll(true)} className="mt-1 h-11 w-full rounded-full border border-border text-[14px] font-bold text-foreground">{tr("Show more")}</button>}
    </section>
  );
}
