"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Statuts (comme WhatsApp) en haut du fil : une rangée de cartes (photo ou texte, avatar entouré tant que pas vu),
 * « Ajouter un statut » pour soi, lecteur plein écran (barres, touche gauche/droite, appui long pour pause,
 * glisser vers le bas pour fermer) et la liste de qui a vu mes statuts. Chaque statut dure 24 h.
 */
import { thumb } from "@/lib/thumb";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, Eye, Pencil, Plus, Send, Trash2, Type, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { useImageEditor } from "@/components/shared/image-editor";
import { shrinkImage } from "@/lib/shrink-image";
import { prepNftImage } from "@/lib/nft/prep-image";
import { Mirage } from "@/components/shared/mirage";
import { STATUS_BGS, STATUS_MAX_BODY, type StatusGroup } from "@/lib/statuses";

const DURATION = 6000;
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "now" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
};
const label = (g: { name: string | null; username: string | null; wallet: string }) => g.name || (g.username ? `@${g.username}` : `${g.wallet.slice(0, 4)}…${g.wallet.slice(-4)}`);

function Ring({ src, unseen, size = 40, plus = false }: { src: string | null; unseen: boolean; size?: number; plus?: boolean }) {
  return (
    <span className="relative inline-block shrink-0 rounded-full p-[2.5px]" style={{ width: size, height: size, background: unseen ? "#ff6a00" : "rgba(255,255,255,.55)" }}>
      {src ? <img src={src} alt="" className="size-full rounded-full border-2 border-black/40 object-cover" /> : <span className="block size-full rounded-full border-2 border-black/40 bg-muted" />}
      {plus && <span className="absolute -bottom-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full border-2 border-card bg-foreground text-background"><Plus className="size-3" strokeWidth={3} /></span>}
    </span>
  );
}

function Preview({ g }: { g: StatusGroup }) {
  const last = g.items[g.items.length - 1];
  return last.kind === "image" && last.media_url
    ? <img src={last.media_url} alt="" className="absolute inset-0 size-full object-cover" />
    : <span className="absolute inset-0 flex items-center justify-center p-3 text-center text-[13px] font-bold leading-snug text-white" style={{ background: last.bg ?? "#111" }}><span className="line-clamp-5">{last.body}</span></span>;
}

export function StatusRow() {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["statuses", walletAddress ?? ""],
    queryFn: () => fetch("/api/statuses", { cache: "no-store" }).then((r) => r.json()) as Promise<{ groups: StatusGroup[]; me: string | null }>,
    staleTime: 30_000,
  });
  const groups = data?.groups ?? [];
  const me = data?.me ?? null;
  const mine = me ? groups.find((g) => g.wallet === me) ?? null : null;
  const others = groups.filter((g) => g !== mine);
  const [open, setOpen] = useState<number | null>(null); // index dans la liste lue (mine d'abord)
  const [composer, setComposer] = useState<null | "menu" | "text" | { file: File }>(null);
  const editor = useImageEditor();
  const fileRef = useRef<HTMLInputElement>(null);
  const play = mine ? [mine, ...others] : others;
  const refresh = () => qc.invalidateQueries({ queryKey: ["statuses"] });

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!raw) return;
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(raw.type) && !/\.(heic|heif)$/i.test(raw.name)) { toast.error(tr("Photos only (JPG, PNG, WEBP)")); return; }
    // HEIC converti en JPEG (sinon le navigateur ne sait pas l'ouvrir), puis réduit
    const f = await prepNftImage(raw).then((x) => shrinkImage(x)).catch(() => raw);
    const out = await editor.edit(f, "Edit status");
    if (out) setComposer({ file: out }); else setComposer(null);
  }

  if (!isAuthenticated && !groups.length) return null;
  return (
    <section className="border-b border-border pb-3 pt-3">
      <div className="mb-2 flex items-center justify-between px-4">
        <h2 className="text-[17px] font-extrabold">{tr("Status")}</h2>
        {isAuthenticated && (
          <div className="flex gap-1.5">
            <button onClick={() => fileRef.current?.click()} aria-label={tr("Photo status")} className="flex size-9 items-center justify-center rounded-full bg-muted active:opacity-70"><Camera className="size-[18px]" /></button>
            <button onClick={() => setComposer("text")} aria-label={tr("Text status")} className="flex size-9 items-center justify-center rounded-full bg-muted active:opacity-70"><Pencil className="size-[17px]" /></button>
          </div>
        )}
      </div>
      <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 touch-pan-x overscroll-x-contain" data-hscroll>
        {isAuthenticated && !mine && (
          <button onClick={() => setComposer("menu")} className="relative flex h-[164px] w-[112px] shrink-0 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card px-2 text-center active:opacity-80">
            <span className="relative flex size-14 items-center justify-center rounded-full bg-muted">
              <Camera className="size-6" />
              <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full border-2 border-card bg-foreground text-background"><Plus className="size-3.5" strokeWidth={3} /></span>
            </span>
            <span className="text-[13px] font-bold leading-tight">{tr("Add a status")}</span>
          </button>
        )}
        {play.map((g, i) => (
          <button key={g.wallet} onClick={() => setOpen(i)} className="relative h-[164px] w-[112px] shrink-0 overflow-hidden rounded-2xl bg-muted text-left active:opacity-85">
            <Preview g={g} />
            <span className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent" />
            <span className="absolute left-2 top-2" onClick={g === mine ? (e) => { e.stopPropagation(); setComposer("menu"); } : undefined}>
              <Ring src={g.avatar} unseen={g.unseen} plus={g === mine} />
            </span>
            <span className="absolute inset-x-2 bottom-2 truncate text-[13px] font-bold text-white">{g === mine ? tr("My status") : label(g)}</span>
          </button>
        ))}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden onChange={pickPhoto} />
      {editor.node}
      {composer === "menu" && <ChoiceSheet onClose={() => setComposer(null)} onPhoto={() => { setComposer(null); fileRef.current?.click(); }} onText={() => setComposer("text")} />}
      {composer === "text" && <TextComposer onClose={() => setComposer(null)} onPosted={() => { setComposer(null); refresh(); }} />}
      {composer && typeof composer === "object" && <PhotoComposer file={composer.file} onClose={() => setComposer(null)} onPosted={() => { setComposer(null); refresh(); }} />}
      {open !== null && play[open] && <Viewer groups={play} start={open} me={me} onClose={() => { setOpen(null); refresh(); }} />}
    </section>
  );
}

function Shell({ children, onClose, dark = true }: { children: React.ReactNode; onClose: () => void; dark?: boolean }) {
  useEffect(() => {
    const h = document.documentElement, prev = h.style.overflow; h.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => { h.style.overflow = prev; window.removeEventListener("keydown", k); };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(<div className={`fixed inset-0 z-[125] flex flex-col ${dark ? "bg-black text-white" : ""}`} role="dialog" aria-modal="true">{children}</div>, document.body);
}

function ChoiceSheet({ onClose, onPhoto, onText }: { onClose: () => void; onPhoto: () => void; onText: () => void }) {
  const { tr } = useT();
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[125] flex items-end justify-center bg-black/50" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-3xl border border-border bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <p className="mb-3 text-center text-[16px] font-extrabold">{tr("Add a status")}</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onPhoto} className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-muted text-[14px] font-bold active:opacity-70"><Camera className="size-6" />{tr("Photo")}</button>
          <button onClick={onText} className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-muted text-[14px] font-bold active:opacity-70"><Type className="size-6" />{tr("Text")}</button>
        </div>
        <p className="mt-3 text-center text-[12px] text-muted-foreground">{tr("Your status disappears after 24 hours.")}</p>
      </div>
    </div>,
    document.body,
  );
}

async function postStatus(fd: FormData, tr: (s: string) => string): Promise<boolean> {
  const r = await fetch("/api/statuses", { method: "POST", body: fd }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (!r?.ok) { toast.error(tr((j as { error?: string }).error ?? "Something went wrong")); return false; }
  toast.success(tr("Status posted"));
  return true;
}

function PhotoComposer({ file, onClose, onPosted }: { file: File; onClose: () => void; onPosted: () => void }) {
  const { tr } = useT();
  const [url, setUrl] = useState("");
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const send = async () => {
    setBusy(true);
    const fd = new FormData(); fd.append("kind", "image"); fd.append("image", file); fd.append("body", cap);
    if (await postStatus(fd, tr)) onPosted(); else setBusy(false);
  };
  return (
    <Shell onClose={onClose}>
      <div className="flex shrink-0 items-center px-3 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={onClose} aria-label={tr("Close")} className="flex size-10 items-center justify-center rounded-full active:bg-white/10"><X className="size-6" /></button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-2">{url && <img src={url} alt="" className="max-h-full max-w-full rounded-xl object-contain" />}</div>
      <div className="flex shrink-0 items-end gap-2 px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-3">
        <textarea value={cap} onChange={(e) => setCap(e.target.value.slice(0, STATUS_MAX_BODY))} rows={1} placeholder={tr("Add a caption")} className="min-h-12 min-w-0 flex-1 resize-none rounded-3xl bg-white/10 px-4 py-3 text-[16px] outline-none placeholder:text-white/50" />
        <button onClick={send} disabled={busy} aria-label={tr("Post")} className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-black disabled:opacity-50">{busy ? <Mirage className="size-5" /> : <Send className="size-5" />}</button>
      </div>
    </Shell>
  );
}

function TextComposer({ onClose, onPosted }: { onClose: () => void; onPosted: () => void }) {
  const { tr } = useT();
  const [text, setText] = useState("");
  const [bg, setBg] = useState(0);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    const fd = new FormData(); fd.append("kind", "text"); fd.append("body", text); fd.append("bg", STATUS_BGS[bg]);
    if (await postStatus(fd, tr)) onPosted(); else setBusy(false);
  };
  const big = text.length < 60 ? 34 : text.length < 140 ? 26 : 20;
  return (
    <Shell onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col transition-colors duration-300" style={{ background: STATUS_BGS[bg] }}>
        <div className="flex shrink-0 items-center justify-between px-3 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-10 items-center justify-center rounded-full active:bg-white/10"><X className="size-6" /></button>
          <button onClick={() => setBg((b) => (b + 1) % STATUS_BGS.length)} aria-label={tr("Color")} className="flex size-10 items-center justify-center rounded-full bg-white/15"><span className="size-5 rounded-full border-2 border-white" style={{ background: STATUS_BGS[(bg + 1) % STATUS_BGS.length] }} /></button>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center px-6">
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value.slice(0, STATUS_MAX_BODY))} placeholder={tr("Type a status")} rows={4}
            className="w-full resize-none bg-transparent text-center font-extrabold leading-tight text-white outline-none placeholder:text-white/60" style={{ fontSize: big }} />
        </div>
        <div className="flex shrink-0 justify-end px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-3">
          <button onClick={send} disabled={busy || !text.trim()} aria-label={tr("Post")} className="flex size-12 items-center justify-center rounded-full bg-white text-black disabled:opacity-50">{busy ? <Mirage className="size-5" /> : <Send className="size-5" />}</button>
        </div>
      </div>
    </Shell>
  );
}

function Viewer({ groups, start, me, onClose }: { groups: StatusGroup[]; start: number; me: string | null; onClose: () => void }) {
  const { tr } = useT();
  const { isAuthenticated } = useAuth();
  const [gi, setGi] = useState(start);
  const g = groups[gi];
  // Reprend au premier statut pas encore vu du compte
  const firstUnseen = (x: StatusGroup) => Math.max(0, x.items.findIndex((i) => !i.seen));
  const [ii, setIi] = useState(() => firstUnseen(groups[start]));
  const [t, setT] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [viewers, setViewers] = useState<null | { wallet: string; name: string | null; username: string | null; avatar: string | null; at: string }[]>(null);
  const [reply, setReply] = useState("");
  const [typing, setTyping] = useState(false);
  const [dragY, setDragY] = useState(0);
  const item = g?.items[ii];
  const mineG = g?.wallet === me;
  const sentView = useRef(new Set<string>());

  const next = useCallback(() => {
    setT(0); setReady(false);
    if (ii < g.items.length - 1) setIi(ii + 1);
    else if (gi < groups.length - 1) { setGi(gi + 1); setIi(firstUnseen(groups[gi + 1])); }
    else onClose();
  }, [ii, gi, g, groups, onClose]);
  const prev = () => {
    setT(0); setReady(false);
    if (ii > 0) setIi(ii - 1);
    else if (gi > 0) { setGi(gi - 1); setIi(groups[gi - 1].items.length - 1); }
  };

  useEffect(() => { if (item?.kind === "text") setReady(true); }, [item]);
  // Vu : une fois par statut, pas pour les siens
  useEffect(() => {
    if (!item || !ready || mineG || !isAuthenticated || sentView.current.has(item.id)) return;
    sentView.current.add(item.id);
    item.seen = true;
    void fetch(`/api/statuses/${item.id}/view`, { method: "POST" }).catch(() => {});
  }, [item, ready, mineG, isAuthenticated]);
  // Minuteur
  useEffect(() => {
    if (!ready || paused || viewers || typing) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = now - last; last = now;
      setT((v) => { const nv = v + dt / DURATION; if (nv >= 1) { queueMicrotask(next); return 1; } return nv; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, paused, viewers, typing, next]);

  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const onDown = (e: React.PointerEvent) => { press.current = { x: e.clientX, y: e.clientY, at: Date.now() }; setPaused(true); };
  const onMove = (e: React.PointerEvent) => { if (press.current) setDragY(Math.max(0, e.clientY - press.current.y)); };
  const onUp = (e: React.PointerEvent) => {
    const p = press.current; press.current = null; setPaused(false);
    if (!p) return;
    if (dragY > 110) { onClose(); return; }
    setDragY(0);
    if (Date.now() - p.at > 280 || Math.abs(e.clientY - p.y) > 12) return; // appui long ou glissé : pas de changement
    if (e.clientX < window.innerWidth / 3) prev(); else next();
  };

  async function remove() {
    if (!item) return;
    const r = await fetch(`/api/statuses/${item.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { toast.success(tr("Status deleted")); onClose(); } else toast.error(tr("Something went wrong"));
  }
  async function answer(text: string) {
    const t = text.trim();
    if (!t || !item) return;
    const what = item.kind === "text" ? item.body : item.body || tr("Photo");
    const msg = `${tr("Replied to your status")}: « ${what.slice(0, 80)}${what.length > 80 ? "…" : ""} »\n${t}`;
    const r = await fetch(`/api/messages/${encodeURIComponent(g.wallet)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: msg }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { toast.error(tr((j as { error?: string }).error ?? "Something went wrong")); return; }
    setReply(""); (document.activeElement as HTMLElement | null)?.blur?.();
    toast.success(tr("Sent"));
  }
  async function showViewers() {
    if (!item) return;
    setViewers([]);
    const j = await fetch(`/api/statuses/${item.id}/viewers`).then((r) => r.json()).catch(() => ({ viewers: [] }));
    setViewers(j.viewers ?? []);
  }

  if (!g || !item) return null;
  return (
    <Shell onClose={onClose}>
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden" style={{ transform: dragY ? `translateY(${dragY}px) scale(${1 - dragY / 2000})` : undefined, transition: dragY ? "none" : "transform .2s", borderRadius: dragY ? 24 : 0 }}>
        {/* Contenu */}
        <div className="absolute inset-0 flex items-center justify-center" style={item.kind === "text" ? { background: item.bg ?? "#111" } : undefined}>
          {item.kind === "image" && item.media_url
            ? <img key={item.id} src={item.media_url} alt="" onLoad={() => setReady(true)} onError={() => setReady(true)} className="max-h-full max-w-full object-contain" />
            : <p className="whitespace-pre-wrap px-8 text-center font-extrabold leading-tight text-white" style={{ fontSize: item.body.length < 60 ? 34 : item.body.length < 140 ? 26 : 20 }}>{item.body}</p>}
          {!ready && <Mirage className="absolute size-6 text-white/70" />}
        </div>
        {/* Zone de gestes */}
        <div className="absolute inset-0 touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        {/* Barres et en-tête */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent px-3 pb-8 pt-[max(10px,env(safe-area-inset-top))]">
          <div className="flex gap-1">
            {g.items.map((x, k) => (
              <span key={x.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                <span className="block h-full bg-white" style={{ width: `${k < ii ? 100 : k === ii ? t * 100 : 0}%` }} />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <Link href={`/profile/${g.wallet}`} onClick={onClose} className="pointer-events-auto flex min-w-0 items-center gap-2.5">
              {g.avatar ? <img src={thumb(g.avatar, 36)} alt="" className="size-9 rounded-full object-cover" /> : <span className="size-9 rounded-full bg-white/20" />}
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-bold">{mineG ? tr("My status") : label(g)}</span>
                <span className="block text-[12px] text-white/70">{ago(item.created_at) === "now" ? tr("now") : ago(item.created_at)}</span>
              </span>
            </Link>
            <span className="flex-1" />
            {mineG && <button onClick={remove} aria-label={tr("Delete")} className="pointer-events-auto flex size-10 items-center justify-center rounded-full active:bg-white/10"><Trash2 className="size-5" /></button>}
            <button onClick={onClose} aria-label={tr("Close")} className="pointer-events-auto flex size-10 items-center justify-center rounded-full active:bg-white/10"><X className="size-6" /></button>
          </div>
        </div>
        {/* Légende et vues */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-4 pb-[max(18px,env(safe-area-inset-bottom))] pt-10 text-center">
          {item.kind === "image" && item.body && <p className="mb-3 whitespace-pre-wrap text-[15px] font-medium">{item.body}</p>}
          {/* Répondre ou réagir comme sur WhatsApp : le message part en privé à l'auteur */}
          {!mineG && isAuthenticated && (
            <form onSubmit={(e) => { e.preventDefault(); void answer(reply); }} className="pointer-events-auto mx-auto flex max-w-md items-center gap-2">
              <input value={reply} onChange={(e) => setReply(e.target.value.slice(0, 500))} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} placeholder={tr("Reply")}
                className="h-11 min-w-0 flex-1 rounded-full border border-white/30 bg-black/40 px-4 text-[16px] text-white outline-none placeholder:text-white/60" />
              {reply.trim()
                ? <button type="submit" aria-label={tr("Send")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black"><Send className="size-5" /></button>
                : ["❤️", "😂", "🔥"].map((em) => <button key={em} type="button" onClick={() => void answer(em)} aria-label={em} className="flex size-11 shrink-0 items-center justify-center rounded-full text-[24px] active:scale-90">{em}</button>)}
            </form>
          )}
          {mineG && <button onClick={showViewers} className="pointer-events-auto mx-auto flex h-10 items-center gap-2 rounded-full bg-white/15 px-4 text-[14px] font-bold"><Eye className="size-4" />{tr("Viewed by")}</button>}
        </div>
      </div>
      {viewers && (
        <div className="fixed inset-0 z-[126] flex items-end justify-center bg-black/50" onClick={() => setViewers(null)}>
          <div onClick={(e) => e.stopPropagation()} className="max-h-[70vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-border bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] text-foreground">
            <p className="mb-2 text-[16px] font-extrabold">{tr("Viewed by")} <span className="num text-muted-foreground">{viewers.length}</span></p>
            {viewers.length === 0 ? <p className="py-6 text-center text-[13px] text-muted-foreground">{tr("No views yet.")}</p> : viewers.map((v) => (
              <Link key={v.wallet} href={`/profile/${v.wallet}`} onClick={onClose} className="flex items-center gap-3 py-2">
                {v.avatar ? <img src={thumb(v.avatar, 40)} alt="" className="size-10 rounded-full object-cover" /> : <span className="size-10 rounded-full bg-muted" />}
                <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{label(v)}</span>
                <span className="num text-[12px] text-muted-foreground">{ago(v.at) === "now" ? tr("now") : ago(v.at)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}
