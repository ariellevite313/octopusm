"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Retouche d'une image avant de la publier (post ou statut), sur le modèle de l'éditeur de X :
 * écran « Modifier l'image » avec une rangée d'outils, chaque outil s'ouvre avec Annuler (X) et Terminé.
 *  - Ajuster : luminosité, contraste, saturation, chaleur, fondu (un curseur, un outil à la fois) ;
 *  - Rogner : format d'origine, 16:9, carré, rotation d'un quart de tour ; glisser et pincer pour placer ;
 *  - Filtre : vignettes nommées ;
 *  - Texte : ajouter, glisser, couleur et taille ;
 *  - Dessiner : au doigt, couleur et épaisseur, annuler le dernier trait.
 * Tout se fait dans le navigateur ; renvoie un JPEG (2048 px au plus sur le grand côté). Les GIF ne passent pas ici.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Contrast, Crop, Droplet, Paintbrush, RectangleHorizontal, RotateCw, SlidersHorizontal, Square, Sun, Thermometer, Trash2, Type, Undo2, Wand2, X, Cloud, Smartphone } from "lucide-react";
import { useT } from "@/lib/i18n";

type Adj = { b: number; c: number; s: number; warm: number; fade: number; sepia: number; gray: number };
const ZERO: Adj = { b: 0, c: 0, s: 0, warm: 0, fade: 0, sepia: 0, gray: 0 };
const FILTERS: { id: string; label: string; adj: Partial<Adj> }[] = [
  { id: "none", label: "No filter", adj: {} },
  { id: "vivid", label: "Vivid", adj: { c: 12, s: 35 } },
  { id: "warm", label: "Warm", adj: { warm: 30, s: 8 } },
  { id: "cool", label: "Cool", adj: { warm: -30 } },
  { id: "fade", label: "Fade", adj: { fade: 45, s: -15 } },
  { id: "mono", label: "Mono", adj: { gray: 100 } },
  { id: "noir", label: "Noir", adj: { gray: 100, c: 35, b: -8 } },
  { id: "vintage", label: "Vintage", adj: { sepia: 45, c: -8, b: 4 } },
];
const ADJ_TOOLS = [
  { k: "b", label: "Brightness", icon: Sun },
  { k: "c", label: "Contrast", icon: Contrast },
  { k: "s", label: "Saturation", icon: Droplet },
  { k: "warm", label: "Warmth", icon: Thermometer },
  { k: "fade", label: "Fade", icon: Cloud },
] as const;
const COLORS = ["#ffffff", "#000000", "#ff6a00", "#ffd60a", "#ff3b30", "#34c759", "#0a84ff"];
const MAX_ZOOM = 4, OUT_MAX = 2048;
type Txt = { id: number; text: string; x: number; y: number; size: number; color: string };
type Stroke = { color: string; w: number; pts: [number, number][] };
type Tool = "home" | "adjust" | "crop" | "filter" | "text" | "draw";
type Edits = { rot: number; aspectId: string; filter: string; adj: Adj; texts: Txt[]; strokes: Stroke[]; zoom: number; pos: { x: number; y: number } };

const sum = (a: Adj, f: Partial<Adj>): Adj => ({ b: a.b + (f.b ?? 0), c: a.c + (f.c ?? 0), s: a.s + (f.s ?? 0), warm: a.warm + (f.warm ?? 0), fade: a.fade + (f.fade ?? 0), sepia: a.sepia + (f.sepia ?? 0), gray: a.gray + (f.gray ?? 0) });
/** Fondu = moins de contraste, noirs relevés */
const eff = (a: Adj) => ({ ...a, c: a.c - Math.max(0, a.fade) * 0.45, b: a.b + Math.max(0, a.fade) * 0.12 });
function cssFilter(raw: Adj): string {
  const a = eff(raw);
  const warmSepia = Math.max(0, a.warm) * 0.5, hue = a.warm < 0 ? Math.round(-a.warm * 0.6) : 0;
  return `brightness(${1 + a.b / 100}) contrast(${Math.max(0, 1 + a.c / 100)}) saturate(${Math.max(0, 1 + a.s / 100)}) sepia(${Math.min(100, a.sepia + warmSepia)}%) grayscale(${Math.min(100, a.gray)}%) hue-rotate(${hue}deg)`;
}
/** Même rendu pixel par pixel, pour les navigateurs sans ctx.filter (anciens Safari) */
function pixels(ctx: CanvasRenderingContext2D, w: number, h: number, raw: Adj) {
  const a = eff(raw);
  const d = ctx.getImageData(0, 0, w, h), p = d.data;
  const br = 1 + a.b / 100, ct = Math.max(0, 1 + a.c / 100), sat = Math.max(0, 1 + a.s / 100);
  const sep = Math.min(100, a.sepia + Math.max(0, a.warm) * 0.5) / 100, gr = Math.min(100, a.gray) / 100, cool = a.warm < 0 ? -a.warm / 100 : 0;
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i] * br, g = p[i + 1] * br, b = p[i + 2] * br;
    r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    if (sep) { const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b; r += (sr - r) * sep; g += (sg - g) * sep; b += (sb - b) * sep; }
    if (gr) { const m = 0.2126 * r + 0.7152 * g + 0.0722 * b; r += (m - r) * gr; g += (m - g) * gr; b += (m - b) * gr; }
    if (cool) { r -= 18 * cool; b += 22 * cool; }
    p[i] = r; p[i + 1] = g; p[i + 2] = b;
  }
  ctx.putImageData(d, 0, 0);
}
function drawText(ctx: CanvasRenderingContext2D, t: Txt, w: number, h: number) {
  const px = Math.round(t.size * w);
  ctx.save();
  ctx.font = `800 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = t.color === "#000000" ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.55)";
  ctx.shadowBlur = px * 0.18;
  ctx.fillStyle = t.color;
  t.text.split("\n").forEach((line, i, all) => ctx.fillText(line, t.x * w, t.y * h + (i - (all.length - 1) / 2) * px * 1.15));
  ctx.restore();
}
function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], w: number, h: number) {
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const s of strokes) {
    if (!s.pts.length) continue;
    ctx.strokeStyle = s.color; ctx.lineWidth = s.w * w;
    ctx.beginPath(); ctx.moveTo(s.pts[0][0] * w, s.pts[0][1] * h);
    for (const [x, y] of s.pts.slice(1)) ctx.lineTo(x * w, y * h);
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] * w + 0.1, s.pts[0][1] * h);
    ctx.stroke();
  }
  ctx.restore();
}

function ToolBtn({ icon: Icon, label, on, onClick }: { icon: React.ElementType; label: string; on?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
      <span className={`flex size-14 items-center justify-center rounded-2xl bg-white/10 active:bg-white/20 ${on ? "ring-2 ring-white" : ""}`}><Icon className="size-6" /></span>
      <span className={`text-[12px] font-semibold ${on ? "text-white" : "text-white/60"}`}>{label}</span>
    </button>
  );
}

export function ImageEditor({ file, onCancel, onDone, title = "Edit image" }: { file: File; onCancel: () => void; onDone: (f: File) => void; title?: string }) {
  const { tr } = useT();
  const [src, setSrc] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>("home");
  const [rot, setRot] = useState(0);
  const [aspectId, setAspectId] = useState("orig");
  const [filter, setFilter] = useState("none");
  const [adj, setAdj] = useState<Adj>(ZERO);
  const [adjKey, setAdjKey] = useState<(typeof ADJ_TOOLS)[number]["k"]>("b");
  const [texts, setTexts] = useState<Txt[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [pen, setPen] = useState({ color: "#ff6a00", w: 0.012 });
  const [sel, setSel] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  const snap = useRef<Edits | null>(null);
  const keepPos = useRef(false);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setSrc(i);
    i.src = u;
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // Image tournée, dessinée une fois par rotation
  const oriented = useMemo(() => {
    if (!src) return null;
    const sw = src.naturalWidth, sh = src.naturalHeight;
    const k = Math.min(1, (OUT_MAX * 1.5) / Math.max(sw, sh));
    const w = Math.round(sw * k), h = Math.round(sh * k);
    const c = document.createElement("canvas");
    const side = rot % 180 !== 0;
    c.width = side ? h : w; c.height = side ? w : h;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(src, -w / 2, -h / 2, w, h);
    return c;
  }, [src, rot]);

  const aspect = aspectId === "169" ? 16 / 9 : aspectId === "1" ? 1 : aspectId === "916" ? 9 / 16 : oriented ? oriented.width / oriented.height : 1;
  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    const fit = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    return () => ro.disconnect();
  }, []);
  const fw = Math.max(0, Math.min(box.w - 32, (box.h - 24) * aspect));
  const fh = fw / aspect;
  const base = oriented && fw ? Math.max(fw / oriented.width, fh / oriented.height) : 1;
  const scale = base * zoom;
  const dw = oriented ? oriented.width * scale : 0, dh = oriented ? oriented.height * scale : 0;
  const clamp = useCallback((p: { x: number; y: number }, w = dw, h = dh) => ({ x: Math.min(0, Math.max(fw - w, p.x)), y: Math.min(0, Math.max(fh - h, p.y)) }), [dw, dh, fw, fh]);

  // Recentré quand le format, la rotation ou la taille change (sauf quand on annule un outil)
  useEffect(() => {
    if (!oriented || !fw) return;
    if (keepPos.current) { keepPos.current = false; return; }
    const b = Math.max(fw / oriented.width, fh / oriented.height);
    setZoom(1);
    setPos({ x: (fw - oriented.width * b) / 2, y: (fh - oriented.height * b) / 2 });
  }, [oriented, fw, fh]);

  // Aperçu (le filtre est posé en CSS sur le canvas)
  useEffect(() => {
    const c = view.current; if (!c || !oriented || !fw) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(fw * dpr); c.height = Math.round(fh * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, fw, fh);
    ctx.drawImage(oriented, pos.x, pos.y, dw, dh);
  }, [oriented, fw, fh, pos, dw, dh]);
  // Dessins par-dessus (sans filtre)
  useEffect(() => {
    const c = ink.current; if (!c || !fw) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(fw * dpr); c.height = Math.round(fh * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, fw, fh);
    drawStrokes(ctx, strokes, fw, fh);
  }, [strokes, fw, fh]);

  const zoomTo = useCallback((z: number, cx = fw / 2, cy = fh / 2) => {
    if (!oriented) return;
    const nz = Math.min(MAX_ZOOM, Math.max(1, z)), ns = base * nz;
    setPos((p) => {
      const ix = (cx - p.x) / scale, iy = (cy - p.y) / scale;
      return clamp({ x: cx - ix * ns, y: cy - iy * ns }, oriented.width * ns, oriented.height * ns);
    });
    setZoom(nz);
  }, [oriented, base, scale, fw, fh, clamp]);

  // Ouvrir un outil garde une copie ; X la remet, Terminé la garde
  const open = (t: Tool) => { snap.current = { rot, aspectId, filter, adj, texts, strokes, zoom, pos }; setTool(t); if (t === "text" && !texts.length) addText(); };
  const cancelTool = () => {
    const s = snap.current;
    if (s) {
      // Format ou rotation changés : le recentrage automatique ne doit pas écraser la position remise
      keepPos.current = s.rot !== rot || s.aspectId !== aspectId;
      setRot(s.rot); setAspectId(s.aspectId); setFilter(s.filter); setAdj(s.adj); setTexts(s.texts); setStrokes(s.strokes); setZoom(s.zoom); setPos(s.pos);
    }
    setSel(null); setTool("home");
  };
  const doneTool = () => { setSel(null); setTool("home"); };

  // Gestes : glisser / pincer (rogner), glisser un texte, dessiner
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const dragTxt = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const rel = (e: React.PointerEvent): [number, number] => { const r = frameEl.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (tool === "draw" && ptrs.current.size === 1) { setStrokes((l) => [...l, { color: pen.color, w: pen.w, pts: [rel(e)] }]); return; }
    if (tool === "text") setSel(null);
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; dragTxt.current = null; }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.current.set(e.pointerId, cur);
    if (tool === "draw") { const p = rel(e); setStrokes((l) => l.length ? [...l.slice(0, -1), { ...l[l.length - 1], pts: [...l[l.length - 1].pts, p] }] : l); return; }
    if (dragTxt.current) {
      const r = frameEl.current!.getBoundingClientRect(), d = dragTxt.current;
      setTexts((l) => l.map((t) => (t.id === d.id ? { ...t, x: Math.min(0.98, Math.max(0.02, (cur.x - r.left) / r.width - d.ox)), y: Math.min(0.98, Math.max(0.02, (cur.y - r.top) / r.height - d.oy)) } : t)));
      return;
    }
    if (tool !== "crop") return;
    if (ptrs.current.size === 2 && pinch.current) {
      const [a, b] = [...ptrs.current.values()], r = frameEl.current!.getBoundingClientRect();
      zoomTo(pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    setPos((p) => clamp({ x: p.x + cur.x - prev.x, y: p.y + cur.y - prev.y }));
  };
  const onUp = (e: React.PointerEvent) => { ptrs.current.delete(e.pointerId); if (ptrs.current.size < 2) pinch.current = null; if (!ptrs.current.size) dragTxt.current = null; };
  const grabText = (t: Txt) => (e: React.PointerEvent) => {
    if (tool !== "text" && tool !== "home") return;
    e.stopPropagation();
    if (tool === "home") open("text");
    const r = frameEl.current!.getBoundingClientRect();
    dragTxt.current = { id: t.id, ox: (e.clientX - r.left) / r.width - t.x, oy: (e.clientY - r.top) / r.height - t.y };
    frameEl.current!.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setSel(t.id);
  };

  const total = sum(adj, FILTERS.find((f) => f.id === filter)?.adj ?? {});
  function addText() {
    const id = Date.now();
    setTexts((l) => [...l, { id, text: tr("Your text"), x: 0.5, y: 0.5, size: 0.08, color: "#ffffff" }]);
    setSel(id);
  }
  const cur = texts.find((t) => t.id === sel) ?? null;
  const patch = (p: Partial<Txt>) => cur && setTexts((l) => l.map((t) => (t.id === cur.id ? { ...t, ...p } : t)));

  async function apply() {
    if (!oriented || !fw) return;
    setBusy(true);
    try {
      const sx = -pos.x / scale, sy = -pos.y / scale, sw = fw / scale, sh = fh / scale;
      const k = Math.min(1, OUT_MAX / Math.max(sw, sh));
      const W = Math.max(1, Math.round(sw * k)), H = Math.max(1, Math.round(sh * k));
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.imageSmoothingQuality = "high";
      const f = cssFilter(total), neutral = JSON.stringify(total) === JSON.stringify(ZERO);
      ctx.filter = f;
      const native = !neutral && ctx.filter === f;
      if (!native) ctx.filter = "none";
      ctx.drawImage(oriented, sx, sy, sw, sh, 0, 0, W, H);
      ctx.filter = "none";
      if (!neutral && !native) pixels(ctx, W, H, total);
      drawStrokes(ctx, strokes, W, H);
      texts.filter((t) => t.text.trim()).forEach((t) => drawText(ctx, t, W, H));
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("export");
      onDone(new File([blob], (file.name.replace(/\.[^.]+$/, "") || "image") + ".jpg", { type: "image/jpeg" }));
    } catch { setBusy(false); }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    const h = document.documentElement, prev = h.style.overflow; h.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); h.style.overflow = prev; };
  }, [onCancel]);

  if (typeof document === "undefined") return null;
  const heads: Record<Tool, string> = { home: title, adjust: "Adjust", crop: "Crop", filter: "Add a filter", text: "Text", draw: "Draw" };
  const home = tool === "home";
  const range = adjKey === "fade" ? [0, 100] : [-60, 60];
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[130] flex flex-col bg-black text-white" role="dialog" aria-modal="true">
      {/* En-tête : X et Suivant (écran principal) ou X et Terminé (outil) */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
        <button onClick={home ? onCancel : cancelTool} aria-label={tr("Close")} className="flex size-11 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><X className="size-6" /></button>
        <p className="truncate text-[18px] font-bold">{tr(heads[tool])}</p>
        <button onClick={home ? apply : doneTool} disabled={!oriented || busy} className="h-11 rounded-full bg-white px-5 text-[15px] font-bold text-black disabled:opacity-40">{tr(home ? "Next" : "Done")}</button>
      </div>

      <div ref={area} className="relative flex min-h-0 flex-1 items-center justify-center">
        {fw > 0 && (
          <div ref={frameEl} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onWheel={(e) => { if (tool !== "crop") return; const r = frameEl.current!.getBoundingClientRect(); zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }}
            className={`relative touch-none select-none ${tool === "crop" ? "cursor-grab active:cursor-grabbing" : tool === "draw" ? "cursor-crosshair" : ""}`} style={{ width: fw, height: fh }}>
            <canvas ref={view} className="block size-full" style={{ filter: cssFilter(total) }} />
            <canvas ref={ink} className="pointer-events-none absolute inset-0 size-full" />
            {tool === "crop" && <>
              <div aria-hidden className="pointer-events-none absolute inset-0 border-2 border-white/90" />
              {[["left-0 top-0", "border-l-4 border-t-4"], ["right-0 top-0", "border-r-4 border-t-4"], ["left-0 bottom-0", "border-l-4 border-b-4"], ["right-0 bottom-0", "border-r-4 border-b-4"]].map(([p, b]) => <span key={p} aria-hidden className={`pointer-events-none absolute size-6 border-white ${p} ${b}`} />)}
              <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35" />
              <div aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35" />
            </>}
            {texts.map((t) => (
              <div key={t.id} onPointerDown={grabText(t)}
                className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-pre text-center font-extrabold leading-[1.15] ${tool === "text" || home ? "cursor-move" : "pointer-events-none"} ${sel === t.id && tool === "text" ? "rounded-md outline outline-2 outline-offset-4 outline-white/80" : ""}`}
                style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, fontSize: t.size * fw, color: t.color, textShadow: `0 0 ${t.size * fw * 0.18}px ${t.color === "#000000" ? "rgba(255,255,255,.55)" : "rgba(0,0,0,.55)"}` }}>
                {t.text || " "}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="shrink-0 pb-[max(16px,env(safe-area-inset-bottom))] pt-4">
        {home && (
          <div className="scrollbar-none flex justify-start gap-2 overflow-x-auto px-4 sm:justify-center">
            <ToolBtn icon={Wand2} label={tr("Adjust")} onClick={() => open("adjust")} />
            <ToolBtn icon={Crop} label={tr("Crop")} onClick={() => open("crop")} />
            <ToolBtn icon={SlidersHorizontal} label={tr("Filter")} onClick={() => open("filter")} />
            <ToolBtn icon={Type} label={tr("Text")} onClick={() => open("text")} />
            <ToolBtn icon={Paintbrush} label={tr("Draw")} onClick={() => open("draw")} />
          </div>
        )}

        {tool === "adjust" && (
          <div className="space-y-4">
            <div className="scrollbar-none flex gap-2 overflow-x-auto px-4 sm:justify-center">
              {ADJ_TOOLS.map((a) => <ToolBtn key={a.k} icon={a.icon} label={tr(a.label)} on={adjKey === a.k} onClick={() => setAdjKey(a.k)} />)}
            </div>
            <div className="mx-auto flex max-w-[520px] items-center gap-3 px-6">
              <input type="range" min={range[0]} max={range[1]} step={1} value={adj[adjKey]} onChange={(e) => setAdj((a) => ({ ...a, [adjKey]: Number(e.target.value) }))} aria-label={tr(ADJ_TOOLS.find((a) => a.k === adjKey)!.label)} className="h-1 flex-1 cursor-pointer accent-white" />
              <span className="num w-9 text-right text-[13px] text-white/60">{adj[adjKey] > 0 ? "+" : ""}{adj[adjKey]}</span>
            </div>
          </div>
        )}

        {tool === "crop" && (
          <div className="space-y-4">
            <div className="flex justify-center gap-5 px-4">
              {([["orig", Smartphone, "Original"], ["169", RectangleHorizontal, "16:9"], ["1", Square, "1:1"]] as const).map(([id, Icon, label]) => (
                <button key={id} onClick={() => setAspectId(id)} aria-label={id === "orig" ? tr(label) : label} className={`flex size-14 items-center justify-center rounded-full ${aspectId === id ? "bg-white text-black" : "bg-white/10"}`}><Icon className="size-6" /></button>
              ))}
              <button onClick={() => setRot((r) => (r + 90) % 360)} aria-label={tr("Rotate")} className="flex size-14 items-center justify-center rounded-full bg-white/10 active:bg-white/20"><RotateCw className="size-6" /></button>
            </div>
            <div className="mx-auto max-w-[520px] px-6">
              <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label={tr("Zoom")} className="h-1 w-full cursor-pointer accent-white" />
            </div>
          </div>
        )}

        {tool === "filter" && (
          <div className="scrollbar-none flex gap-3 overflow-x-auto px-4">
            {FILTERS.map((f) => (
              <button key={f.id} onClick={() => setFilter(f.id)} className="shrink-0 text-center">
                <span className={`block h-[86px] w-[72px] overflow-hidden rounded-xl border-2 ${filter === f.id ? "border-white" : "border-transparent"}`}>
                  {src && <img src={src.src} alt="" className="size-full object-cover" style={{ filter: cssFilter(sum(adj, f.adj)), transform: `rotate(${rot}deg)` }} />}
                </span>
                <span className={`mt-1.5 block text-[13px] font-semibold ${filter === f.id ? "text-white" : "text-white/60"}`}>{tr(f.label)}</span>
              </button>
            ))}
          </div>
        )}

        {tool === "text" && (
          <div className="mx-auto max-w-[560px] space-y-3 px-4">
            {cur ? (
              <>
                <div className="flex items-center gap-2">
                  <textarea value={cur.text} onChange={(e) => patch({ text: e.target.value.slice(0, 120) })} rows={1}
                    className="min-h-11 min-w-0 flex-1 resize-none rounded-2xl bg-white/10 px-4 py-2.5 text-[16px] font-semibold outline-none" />
                  <button onClick={() => { setTexts((l) => l.filter((t) => t.id !== cur.id)); setSel(null); }} aria-label={tr("Remove")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10"><Trash2 className="size-5" /></button>
                </div>
                <div className="flex items-center gap-2">
                  {COLORS.map((c) => <button key={c} onClick={() => patch({ color: c })} aria-label={c} className={`size-8 shrink-0 rounded-full border-2 ${cur.color === c ? "border-white" : "border-white/20"}`} style={{ background: c }} />)}
                  <input type="range" min={0.04} max={0.2} step={0.005} value={cur.size} onChange={(e) => patch({ size: Number(e.target.value) })} aria-label={tr("Size")} className="ml-2 h-1 min-w-0 flex-1 cursor-pointer accent-white" />
                </div>
              </>
            ) : <p className="text-center text-[13px] text-white/60">{tr("Tap a text to edit it, or add one.")}</p>}
            <button onClick={addText} className="h-11 w-full rounded-full bg-white/10 text-[14px] font-bold active:bg-white/20">{tr("Add text")}</button>
          </div>
        )}

        {tool === "draw" && (
          <div className="mx-auto flex max-w-[560px] items-center gap-2 px-4">
            {COLORS.map((c) => <button key={c} onClick={() => setPen((p) => ({ ...p, color: c }))} aria-label={c} className={`size-8 shrink-0 rounded-full border-2 ${pen.color === c ? "border-white" : "border-white/20"}`} style={{ background: c }} />)}
            <input type="range" min={0.004} max={0.04} step={0.001} value={pen.w} onChange={(e) => setPen((p) => ({ ...p, w: Number(e.target.value) }))} aria-label={tr("Size")} className="ml-1 h-1 min-w-0 flex-1 cursor-pointer accent-white" />
            <button onClick={() => setStrokes((l) => l.slice(0, -1))} disabled={!strokes.length} aria-label={tr("Undo")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 disabled:opacity-40"><Undo2 className="size-5" /></button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Ouvre l'éditeur et rend la promesse du fichier retouché (null si annulé). Les GIF sont rendus tels quels. */
export function useImageEditor() {
  const [job, setJob] = useState<{ file: File; title?: string; resolve: (f: File | null) => void } | null>(null);
  const edit = useCallback((file: File, title?: string) => new Promise<File | null>((resolve) => {
    if (file.type === "image/gif" || !file.type.startsWith("image/")) { resolve(file); return; }
    setJob({ file, title, resolve });
  }), []);
  const node = job ? <ImageEditor file={job.file} title={job.title} onCancel={() => { job.resolve(null); setJob(null); }} onDone={(f) => { job.resolve(f); setJob(null); }} /> : null;
  return { edit, node };
}
