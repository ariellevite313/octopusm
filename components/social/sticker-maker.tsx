"use client";
/**
 * Créer son propre sticker (comme WhatsApp) : à partir d'une photo, d'une courte vidéo (3 s, sticker animé) ou d'un texte.
 * Fond transparent (damier), on place l'image (glisser, pincer, curseur), puis :
 *  - Forme : libre, rond ou carré arrondi ;
 *  - Détourer : retire un fond uni (photo) ;
 *  - Gomme : efface au doigt (photo), avec annuler ;
 *  - Contour blanc comme un autocollant ;
 *  - Texte : un mot ou une phrase, couleur au choix, à glisser.
 * Photo et texte : WebP transparent 512 × 512. Vidéo : GIF animé transparent. Tout est fait dans le navigateur.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Circle, Eraser, Image as ImageIcon, Scissors, Square, SquareDashed, Type, Undo2, Video, Wand2, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { encodeGif, GIF_CLEAR, loadVideo, quantize, seek } from "@/lib/video-gif";
import { prepNftImage } from "@/lib/nft/prep-image";

type Shape = "free" | "circle" | "rounded";
type Stroke = { w: number; pts: [number, number][] };
type Txt = { text: string; color: string; x: number; y: number };
type Src = { el: HTMLImageElement | HTMLVideoElement; w: number; h: number };
export type MadeSticker = { id: string; url: string; animated: boolean };

const COLORS = ["#ffffff", "#000000", "#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#0a84ff", "#af52de", "#ff2d92", "#ff6a00"];
const CLIP_S = 3;
const CHECKER = { backgroundColor: "#2a2a2a", backgroundImage: "linear-gradient(45deg,#3a3a3a 25%,transparent 25%,transparent 75%,#3a3a3a 75%),linear-gradient(45deg,#3a3a3a 25%,transparent 25%,transparent 75%,#3a3a3a 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" };

/** Retire le fond uni : remplissage depuis les bords, pour les pixels proches de la couleur moyenne du bord */
function removeBackground(ctx: CanvasRenderingContext2D, S: number, tol: number) {
  const d = ctx.getImageData(0, 0, S, S), p = d.data;
  let r = 0, g = 0, b = 0, n = 0;
  const edge = (x: number, y: number) => { const i = (y * S + x) * 4; if (p[i + 3] < 10) return; r += p[i]; g += p[i + 1]; b += p[i + 2]; n++; };
  for (let k = 0; k < S; k += 2) { edge(k, 0); edge(k, S - 1); edge(0, k); edge(S - 1, k); }
  if (!n) return;
  r /= n; g /= n; b /= n;
  const t2 = tol * tol * 3, seen = new Uint8Array(S * S), q: number[] = [];
  const near = (i: number) => { const j = i * 4; if (p[j + 3] < 10) return true; const dr = p[j] - r, dg = p[j + 1] - g, db = p[j + 2] - b; return dr * dr + dg * dg + db * db <= t2; };
  for (let k = 0; k < S; k++) for (const i of [k, (S - 1) * S + k, k * S, k * S + S - 1]) if (!seen[i] && near(i)) { seen[i] = 1; q.push(i); }
  while (q.length) {
    const i = q.pop()!, x = i % S, y = (i / S) | 0;
    p[i * 4 + 3] = 0;
    for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, y > 0 ? i - S : -1, y < S - 1 ? i + S : -1]) if (j >= 0 && !seen[j] && near(j)) { seen[j] = 1; q.push(j); }
  }
  ctx.putImageData(d, 0, 0);
}

type Opts = { src: Src | null; zoom: number; pos: { x: number; y: number }; stage: number; shape: Shape; magic: boolean; tol: number; strokes: Stroke[]; outline: boolean; text: Txt | null };
/** Dessine le sticker dans un carré de `S` pixels */
function render(ctx: CanvasRenderingContext2D, S: number, o: Opts) {
  ctx.clearRect(0, 0, S, S);
  const k = S / o.stage;
  const layer = document.createElement("canvas"); layer.width = S; layer.height = S;
  const l = layer.getContext("2d", { willReadFrequently: true })!;
  if (o.src) {
    const base = o.stage / Math.max(o.src.w, o.src.h), dw = o.src.w * base * o.zoom * k, dh = o.src.h * base * o.zoom * k;
    l.imageSmoothingQuality = "high";
    l.drawImage(o.src.el, S / 2 + o.pos.x * k - dw / 2, S / 2 + o.pos.y * k - dh / 2, dw, dh);
    if (o.magic) removeBackground(l, S, o.tol);
    if (o.strokes.length) {
      l.save(); l.globalCompositeOperation = "destination-out"; l.lineCap = "round"; l.lineJoin = "round"; l.strokeStyle = "#000";
      for (const s of o.strokes) { l.lineWidth = s.w * S; l.beginPath(); s.pts.forEach(([x, y], i) => (i ? l.lineTo(x * S, y * S) : l.moveTo(x * S, y * S))); if (s.pts.length === 1) l.lineTo(s.pts[0][0] * S + 0.1, s.pts[0][1] * S); l.stroke(); }
      l.restore();
    }
    if (o.shape !== "free") {
      l.save(); l.globalCompositeOperation = "destination-in"; l.beginPath();
      if (o.shape === "circle") l.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
      else l.roundRect(S * 0.04, S * 0.04, S * 0.92, S * 0.92, S * 0.16);
      l.fill(); l.restore();
    }
  }
  if (o.text?.text.trim()) {
    const t = o.text, lines = t.text.split("\n"), px = Math.round(S * (lines.length > 2 || t.text.length > 24 ? 0.1 : 0.14));
    l.save(); l.font = `900 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`; l.textAlign = "center"; l.textBaseline = "middle";
    l.lineJoin = "round"; l.lineWidth = px * 0.18; l.strokeStyle = t.color === "#000000" ? "#ffffff" : "#000000"; l.fillStyle = t.color;
    lines.forEach((line, i) => { const y = t.y * S + (i - (lines.length - 1) / 2) * px * 1.1; l.strokeText(line, t.x * S, y); l.fillText(line, t.x * S, y); });
    l.restore();
  }
  if (o.outline) {
    // Contour blanc : la silhouette décalée tout autour, puis le sticker par-dessus
    const sil = document.createElement("canvas"); sil.width = S; sil.height = S;
    const s = sil.getContext("2d")!; s.drawImage(layer, 0, 0); s.globalCompositeOperation = "source-in"; s.fillStyle = "#ffffff"; s.fillRect(0, 0, S, S);
    const r = Math.max(2, S * 0.022);
    for (let a = 0; a < 16; a++) ctx.drawImage(sil, Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
  }
  ctx.drawImage(layer, 0, 0);
}

export function StickerMaker({ onClose, onCreated }: { onClose: () => void; onCreated: (s: MadeSticker) => void }) {
  const { tr } = useT();
  const [mode, setMode] = useState<"pick" | "image" | "video" | "text">("pick");
  const [src, setSrc] = useState<Src | null>(null);
  const [dur, setDur] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(CLIP_S);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [shape, setShape] = useState<Shape>("free");
  const [magic, setMagic] = useState(false);
  const [tol, setTol] = useState(40);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [eraser, setEraser] = useState(false);
  const [brush, setBrush] = useState(0.05);
  const [outline, setOutline] = useState(true);
  const [text, setText] = useState<Txt | null>(null);
  const [panel, setPanel] = useState<"shape" | "magic" | "eraser" | "text" | null>(null);
  const [busy, setBusy] = useState(0);
  const [stage, setStage] = useState(320);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    const h = document.documentElement, prev = h.style.overflow; h.style.overflow = "hidden";
    return () => { h.style.overflow = prev; if (urlRef.current) URL.revokeObjectURL(urlRef.current); };
  }, []);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setStage(Math.max(200, Math.min(440, el.clientWidth - 32, el.clientHeight - 24)));
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => ro.disconnect();
  }, [mode]);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try {
      if (f.type.startsWith("video/")) {
        const { v, url } = await loadVideo(f);
        urlRef.current = url; v.loop = false;
        const d = v.duration || CLIP_S;
        setSrc({ el: v, w: v.videoWidth, h: v.videoHeight }); setDur(d); setStart(0); setEnd(Math.min(CLIP_S, d)); setMode("video");
        void filmstrip(f, d).then(setThumbs).catch(() => setThumbs([]));
      } else {
        const img = await prepNftImage(f);
        const url = URL.createObjectURL(img); urlRef.current = url;
        const i = new Image();
        await new Promise<void>((ok, ko) => { i.onload = () => ok(); i.onerror = () => ko(new Error("Use a JPG, PNG, WEBP or GIF image")); i.src = url; });
        setSrc({ el: i, w: i.naturalWidth, h: i.naturalHeight }); setMode("image");
      }
      setZoom(1); setPos({ x: 0, y: 0 }); setStrokes([]); setMagic(false); setText(null); setShape("free");
    } catch (err) { toast.error(tr((err as Error).message || "This file cannot be read")); }
  }

  const opts = useCallback((): Opts => ({ src, zoom, pos, stage, shape, magic: magic && mode === "image", tol, strokes: mode === "image" ? strokes : [], outline, text }), [src, zoom, pos, stage, shape, magic, mode, tol, strokes, outline, text]);

  // Aperçu ; pour la vidéo, l'extrait choisi tourne en boucle
  useEffect(() => {
    const c = view.current; if (!c || mode === "pick") return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), S = Math.round(stage * dpr);
    c.width = S; c.height = S;
    const ctx = c.getContext("2d")!;
    if (mode !== "video") { render(ctx, S, { ...opts(), magic: opts().magic }); return; }
    const v = src!.el as HTMLVideoElement, len = Math.max(0.3, end - start);
    let raf = 0, stop = false;
    v.currentTime = start; void v.play().catch(() => {});
    const tick = () => {
      if (stop) return;
      if (v.currentTime >= start + len || v.currentTime < start - 0.2) v.currentTime = start;
      render(ctx, S, opts());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { stop = true; cancelAnimationFrame(raf); v.pause(); };
  }, [mode, stage, opts, src, start, end]);

  // Gestes : glisser / pincer pour placer, gomme, glisser le texte
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const dragText = useRef(false);
  const stageEl = useRef<HTMLDivElement>(null);
  const rel = (e: React.PointerEvent): [number, number] => { const r = stageEl.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [x, y] = rel(e);
    if (text && panel === "text" && Math.abs(x - text.x) < 0.35 && Math.abs(y - text.y) < 0.12) { dragText.current = true; return; }
    if (eraser && mode === "image" && ptrs.current.size === 1) { setStrokes((l) => [...l, { w: brush, pts: [[x, y]] }]); return; }
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.current.set(e.pointerId, cur);
    if (dragText.current) { const [x, y] = rel(e); setText((t) => (t ? { ...t, x: Math.min(0.95, Math.max(0.05, x)), y: Math.min(0.95, Math.max(0.05, y)) } : t)); return; }
    if (eraser && mode === "image") { const p = rel(e); setStrokes((l) => (l.length ? [...l.slice(0, -1), { ...l[l.length - 1], pts: [...l[l.length - 1].pts, p] }] : l)); return; }
    if (ptrs.current.size === 2 && pinch.current) { const [a, b] = [...ptrs.current.values()]; setZoom(Math.min(5, Math.max(0.3, pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d)))); return; }
    if (mode !== "text") setPos((p) => ({ x: p.x + cur.x - prev.x, y: p.y + cur.y - prev.y }));
  };
  const onUp = (e: React.PointerEvent) => { ptrs.current.delete(e.pointerId); if (ptrs.current.size < 2) pinch.current = null; if (!ptrs.current.size) dragText.current = false; };

  async function save() {
    setBusy(0.01);
    try {
      let blob: Blob | null = null;
      if (mode === "video") {
        const v = src!.el as HTMLVideoElement; v.pause();
        const len = Math.max(0.5, end - start);
        for (const [S, fps] of [[320, 10], [256, 8], [200, 8]] as const) {
          const c = document.createElement("canvas"); c.width = S; c.height = S;
          const ctx = c.getContext("2d", { willReadFrequently: true })!;
          const n = Math.max(2, Math.floor(len * fps)), frames: Uint8Array[] = [];
          for (let i = 0; i < n; i++) {
            await seek(v, start + i / fps);
            render(ctx, S, opts());
            const px = ctx.getImageData(0, 0, S, S).data, idx = quantize(px, S, S);
            for (let j = 0; j < idx.length; j++) if (px[j * 4 + 3] < 128) idx[j] = GIF_CLEAR;
            frames.push(idx);
            setBusy(Math.max(0.01, (i + 1) / n));
          }
          const gif = encodeGif(frames, S, S, Math.round(100 / fps), true);
          if (gif.size <= 1.4 * 1024 * 1024) { blob = gif; break; }
        }
        if (!blob) throw new Error("The video is too heavy. Try a shorter one.");
      } else {
        const c = document.createElement("canvas"); c.width = 512; c.height = 512;
        render(c.getContext("2d", { willReadFrequently: true })!, 512, opts());
        blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.9));
        // Ancien Safari : pas de WebP, on garde un PNG transparent
        if (!blob || blob.type !== "image/webp") blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
        if (!blob) throw new Error("Something went wrong");
      }
      const fd = new FormData();
      fd.append("file", new File([blob], `sticker.${blob.type.split("/")[1]}`, { type: blob.type }));
      const r = await fetch("/api/stickers", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Something went wrong");
      toast.success(tr("Sticker created"));
      onCreated(j as MadeSticker);
    } catch (e) { toast.error(tr((e as Error).message)); setBusy(0); }
  }

  if (typeof document === "undefined") return null;
  const ready = mode === "text" ? !!text?.text.trim() : !!src;
  const Tool = ({ id, icon: Icon, label, on, onClick }: { id?: typeof panel; icon: React.ElementType; label: string; on?: boolean; onClick?: () => void }) => (
    <button onClick={onClick ?? (() => setPanel((p) => (p === id ? null : id!)))} className="flex w-16 shrink-0 flex-col items-center gap-1">
      <span className={`flex size-12 items-center justify-center rounded-2xl ${on || (id && panel === id) ? "bg-white text-black" : "bg-white/10"}`}><Icon className="size-5" /></span>
      <span className="text-[11px] font-semibold text-white/70">{label}</span>
    </button>
  );
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[140] flex flex-col bg-black text-white" role="dialog" aria-modal="true">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={mode === "pick" ? onClose : () => { setMode("pick"); setSrc(null); setText(null); setPanel(null); }} aria-label={tr("Close")} className="flex size-11 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><X className="size-6" /></button>
        <p className="truncate text-[18px] font-bold">{tr("Create a sticker")}</p>
        {mode === "pick" ? <span className="w-11" /> : (
          <button onClick={save} disabled={!ready || busy > 0} className="h-11 min-w-[84px] rounded-full bg-white px-5 text-[15px] font-bold text-black disabled:opacity-40">
            {busy > 0 ? (busy < 1 && mode === "video" ? `${Math.round(busy * 100)}%` : <Mirage className="mx-auto size-5" />) : tr("Save")}
          </button>
        )}
      </div>

      {mode === "pick" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
          <div className="grid w-full max-w-sm grid-cols-3 gap-3">
            <button onClick={() => { if (file.current) { file.current.accept = "image/*"; file.current.click(); } }} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-3xl bg-white/10 text-[14px] font-bold active:bg-white/20"><ImageIcon className="size-7" />{tr("Photo")}</button>
            <button onClick={() => { if (file.current) { file.current.accept = "video/*"; file.current.click(); } }} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-3xl bg-white/10 text-[14px] font-bold active:bg-white/20"><Video className="size-7" />{tr("Video")}</button>
            <button onClick={() => { setMode("text"); setText({ text: "", color: "#ffffff", x: 0.5, y: 0.5 }); setPanel("text"); setOutline(false); }} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-3xl bg-white/10 text-[14px] font-bold active:bg-white/20"><Type className="size-7" />{tr("Text")}</button>
          </div>
          <p className="max-w-xs text-center text-[13px] text-white/60">{tr("A video becomes an animated sticker (3 seconds).")}</p>
          <input ref={file} type="file" hidden onChange={pick} />
        </div>
      ) : (
        <>
          <div ref={box} className="relative flex min-h-0 flex-1 items-center justify-center">
            <div ref={stageEl} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              className={`relative touch-none select-none overflow-hidden rounded-2xl ${eraser ? "cursor-crosshair" : "cursor-grab"}`} style={{ width: stage, height: stage, ...CHECKER }}>
              <canvas ref={view} className="block size-full" />
              <div aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl border border-dashed border-white/40" />
            </div>
          </div>

          <div className="mx-auto w-full max-w-[560px] shrink-0 space-y-3 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3">
            {mode === "video" && <Trim dur={dur} start={start} end={end} thumbs={thumbs} onChange={(a, b) => { setStart(a); setEnd(b); }} />}
            {mode !== "text" && !panel && (
              <input type="range" min={0.3} max={5} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label={tr("Zoom")} className="h-1 w-full cursor-pointer accent-white" />
            )}
            {panel === "shape" && (
              <div className="flex justify-center gap-3">
                {([["free", SquareDashed, "Free"], ["circle", Circle, "Circle"], ["rounded", Square, "Rounded"]] as const).map(([id, Icon, label]) => (
                  <button key={id} onClick={() => setShape(id)} aria-label={tr(label)} className={`flex size-12 items-center justify-center rounded-full ${shape === id ? "bg-white text-black" : "bg-white/10"}`}><Icon className="size-5" /></button>
                ))}
              </div>
            )}
            {panel === "magic" && (
              <div className="flex items-center gap-3">
                <button onClick={() => setMagic((m) => !m)} className={`h-10 shrink-0 rounded-full px-4 text-[13px] font-bold ${magic ? "bg-white text-black" : "bg-white/10"}`}>{tr(magic ? "On" : "Off")}</button>
                <input type="range" min={10} max={90} step={1} value={tol} onChange={(e) => setTol(Number(e.target.value))} disabled={!magic} aria-label={tr("Strength")} className="h-1 flex-1 cursor-pointer accent-white disabled:opacity-40" />
              </div>
            )}
            {panel === "eraser" && (
              <div className="flex items-center gap-3">
                <button onClick={() => setStrokes((l) => l.slice(0, -1))} disabled={!strokes.length} aria-label={tr("Undo")} className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 disabled:opacity-40"><Undo2 className="size-5" /></button>
                <input type="range" min={0.02} max={0.15} step={0.005} value={brush} onChange={(e) => setBrush(Number(e.target.value))} aria-label={tr("Size")} className="h-1 flex-1 cursor-pointer accent-white" />
              </div>
            )}
            {panel === "text" && (
              <div className="space-y-2.5">
                <input value={text?.text ?? ""} autoFocus onChange={(e) => setText((t) => ({ ...(t ?? { color: "#ffffff", x: 0.5, y: mode === "text" ? 0.5 : 0.85 }), text: e.target.value.slice(0, 40) }))} placeholder={tr("Your text")}
                  className="h-11 w-full rounded-2xl bg-white/10 px-4 text-[16px] font-semibold outline-none" />
                <div className="scrollbar-none flex gap-2 overflow-x-auto">
                  {COLORS.map((c) => <button key={c} onClick={() => setText((t) => ({ ...(t ?? { text: "", x: 0.5, y: 0.85 }), color: c }))} aria-label={c} className={`size-8 shrink-0 rounded-full border-[3px] ${text?.color === c ? "border-white" : "border-white/15"}`} style={{ background: c }} />)}
                </div>
              </div>
            )}
            <div className="scrollbar-none flex justify-center gap-1 overflow-x-auto">
              {mode !== "text" && <Tool id="shape" icon={Scissors} label={tr("Shape")} />}
              {mode === "image" && <Tool id="magic" icon={Wand2} label={tr("Cut out")} on={magic} />}
              {mode === "image" && <Tool icon={Eraser} label={tr("Eraser")} on={eraser} onClick={() => { setEraser((x) => !x); setPanel((p) => (eraser ? (p === "eraser" ? null : p) : "eraser")); }} />}
              <Tool icon={Circle} label={tr("Outline")} on={outline} onClick={() => setOutline((x) => !x)} />
              <Tool id="text" icon={Type} label={tr("Text")} />
            </div>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}

/** 8 vignettes de la vidéo pour la barre de découpe */
async function filmstrip(f: File, d: number): Promise<string[]> {
  const { v, url } = await loadVideo(f);
  try {
    const c = document.createElement("canvas"), h = 64, w = Math.max(24, Math.round((h * v.videoWidth) / Math.max(1, v.videoHeight)));
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!, out: string[] = [];
    for (let i = 0; i < 8; i++) { await seek(v, Math.min(d - 0.05, ((i + 0.5) / 8) * d)); ctx.drawImage(v, 0, 0, w, h); out.push(c.toDataURL("image/jpeg", 0.6)); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Barre de découpe comme WhatsApp : vignettes, poignées début et fin (3 s au plus), glisser le cadre entier */
function Trim({ dur, start, end, thumbs, onChange }: { dur: number; start: number; end: number; thumbs: string[]; onChange: (a: number, b: number) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "a" | "b" | "move"; x0: number; a0: number; b0: number } | null>(null);
  const at = (clientX: number) => { const r = bar.current!.getBoundingClientRect(); return Math.min(dur, Math.max(0, ((clientX - r.left) / r.width) * dur)); };
  const down = (kind: "a" | "b" | "move") => (e: React.PointerEvent) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { kind, x0: e.clientX, a0: start, b0: end }; };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const t = at(e.clientX);
    if (d.kind === "a") { const a = Math.min(t, end - 0.5); onChange(Math.max(a, end - CLIP_S, 0), end); }
    else if (d.kind === "b") { const b = Math.max(t, start + 0.5); onChange(start, Math.min(b, start + CLIP_S, dur)); }
    else { const r = bar.current!.getBoundingClientRect(), dt = ((e.clientX - d.x0) / r.width) * dur, len = d.b0 - d.a0; const a = Math.min(dur - len, Math.max(0, d.a0 + dt)); onChange(a, a + len); }
  };
  const up = () => { drag.current = null; };
  const pa = (start / Math.max(0.01, dur)) * 100, pb = (end / Math.max(0.01, dur)) * 100;
  return (
    <div className="space-y-1.5">
      <p className="num text-center text-[12px] font-semibold text-white/80">{mmss(start)}.{Math.floor((start % 1) * 10)} - {mmss(end)}.{Math.floor((end % 1) * 10)}</p>
      <div ref={bar} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="relative h-12 touch-none select-none overflow-hidden rounded-lg bg-white/10">
        <div className="flex size-full">{thumbs.map((u, i) => <span key={i} className="h-full flex-1 bg-cover bg-center" style={{ backgroundImage: `url(${u})` }} />)}</div>
        <span className="pointer-events-none absolute inset-y-0 left-0 bg-black/60" style={{ width: `${pa}%` }} />
        <span className="pointer-events-none absolute inset-y-0 right-0 bg-black/60" style={{ width: `${100 - pb}%` }} />
        <div onPointerDown={down("move")} className="absolute inset-y-0 cursor-grab rounded-md border-y-[3px] border-white" style={{ left: `${pa}%`, width: `${pb - pa}%` }}>
          <span onPointerDown={down("a")} className="absolute inset-y-0 -left-1 w-4 cursor-ew-resize rounded-l-md bg-white" />
          <span onPointerDown={down("b")} className="absolute inset-y-0 -right-1 w-4 cursor-ew-resize rounded-r-md bg-white" />
        </div>
      </div>
    </div>
  );
}
