"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Recadrage d'une image avant l'envoi (façon X) : bannière 3:1, photo de profil ronde, logo ou NFT carré.
 * On glisse l'image pour la placer, on zoome au curseur, à deux doigts ou à la molette.
 * Renvoie une image JPEG (1500 × 500 pour une bannière, 1024 × 1024 pour un carré).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ZoomIn, ZoomOut } from "lucide-react";
import { useT } from "@/lib/i18n";

const MAX_ZOOM = 4;

export type CropRect = { x: number; y: number; w: number; h: number };
/** GIF animé : pas de redessin ici (l'animation serait perdue), on renvoie le fichier et la zone choisie, découpée par le serveur. */
export function BannerCropper({ file, onCancel, onDone, rectOnly = false, aspect = 3, outW = 1500, round = false, title = "Edit banner" }: {
  file: File; onCancel: () => void; onDone: (blob: Blob, rect?: CropRect) => void; rectOnly?: boolean;
  /** largeur / hauteur du cadre (3 = bannière, 1 = carré) */ aspect?: number; outW?: number; round?: boolean; title?: string;
}) {
  const { tr } = useT();
  const OUT_W = outW, OUT_H = Math.round(outW / aspect);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const frame = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [fw, setFw] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);

  const fh = fw / aspect;
  const base = nat && fw ? Math.max(fw / nat.w, fh / nat.h) : 1;
  const scale = base * zoom;
  const dw = nat ? nat.w * scale : 0, dh = nat ? nat.h * scale : 0;

  // L'image couvre toujours tout le cadre
  const clamp = useCallback((p: { x: number; y: number }, w = dw, h = dh) => ({
    x: Math.min(0, Math.max(fw - w, p.x)),
    y: Math.min(0, Math.max(fh - h, p.y)),
  }), [dw, dh, fw, fh]);

  useLayoutEffect(() => {
    const el = frame.current; if (!el) return;
    const ro = new ResizeObserver(() => setFw(el.clientWidth));
    ro.observe(el); setFw(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  // Au départ : image centrée
  useEffect(() => {
    if (!nat || !fw) return;
    const b = Math.max(fw / nat.w, fh / nat.h);
    setPos({ x: (fw - nat.w * b) / 2, y: (fh - nat.h * b) / 2 });
    setZoom(1);
  }, [nat, fw, fh]);

  // Zoom autour d'un point du cadre (le centre par défaut)
  const zoomTo = useCallback((z: number, cx = fw / 2, cy = fh / 2) => {
    if (!nat) return;
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    const ns = base * nz;
    setPos((p) => {
      const ix = (cx - p.x) / scale, iy = (cy - p.y) / scale;
      const w = nat.w * ns, h = nat.h * ns;
      return { x: Math.min(0, Math.max(fw - w, cx - ix * ns)), y: Math.min(0, Math.max(fh - h, cy - iy * ns)) };
    });
    setZoom(nz);
  }, [nat, base, scale, fw, fh]);

  const onDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.current.set(e.pointerId, cur);
    if (ptrs.current.size === 2 && pinch.current) {
      const [a, b] = [...ptrs.current.values()];
      const r = frame.current!.getBoundingClientRect();
      zoomTo(pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    setPos((p) => clamp({ x: p.x + cur.x - prev.x, y: p.y + cur.y - prev.y }));
  };
  const onUp = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    const r = frame.current!.getBoundingClientRect();
    zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);

  const apply = () => {
    if (!nat || !img.current) return;
    if (file.type === "image/gif" || rectOnly) {
      const r = (n: number) => Math.max(0, Math.round(n));
      onDone(file, { x: r(-pos.x / scale), y: r(-pos.y / scale), w: Math.min(nat.w, r(fw / scale)), h: Math.min(nat.h, r(fh / scale)) });
      return;
    }
    const c = document.createElement("canvas");
    c.width = OUT_W; c.height = OUT_H;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img.current, -pos.x / scale, -pos.y / scale, fw / scale, fh / scale, 0, 0, OUT_W, OUT_H);
    c.toBlob((b) => b && onDone(b), "image/jpeg", 0.9);
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[120] flex flex-col bg-black text-white" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-3 pt-[max(12px,env(safe-area-inset-top))] pb-3">
        <button onClick={onCancel} aria-label={tr("Close")} className="flex size-10 items-center justify-center rounded-full hover:bg-white/10"><X className="size-6" /></button>
        <p className="text-[17px] font-bold">{tr(title)}</p>
        <button onClick={apply} disabled={!nat} className="h-9 rounded-full bg-white px-4 text-[14px] font-bold text-black disabled:opacity-40">{tr("Done")}</button>
      </div>
      <div className="flex flex-1 flex-col justify-center px-0 sm:px-6">
        <div ref={frame} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}
          className={`relative mx-auto w-full cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing ${aspect >= 2 ? "max-w-[700px]" : "max-w-[min(440px,86vw)]"}`} style={{ height: fh || undefined, aspectRatio: fw ? undefined : `${aspect} / 1` }}>
          {url && <img ref={img} src={url} alt="" draggable={false} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            className="pointer-events-none absolute left-0 top-0 max-w-none" style={nat ? { width: dw, height: dh, transform: `translate(${pos.x}px, ${pos.y}px)` } : { opacity: 0 }} />}
          {/* Grille des tiers et bord du cadre */}
          <div aria-hidden className={`pointer-events-none absolute inset-0 border-2 border-white/90 ${round ? "rounded-full" : ""}`} style={round ? { boxShadow: "0 0 0 999px rgba(0,0,0,.55)" } : undefined} />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </div>
        <p className="mt-4 text-center text-[13px] text-white/60">{tr("Drag to reposition, pinch or use the slider to zoom")}</p>
      </div>
      <div className="mx-auto flex w-full max-w-[520px] items-center gap-3 px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-2">
        <button onClick={() => zoomTo(zoom / 1.2)} aria-label={tr("Zoom out")} className="flex size-9 items-center justify-center rounded-full hover:bg-white/10"><ZoomOut className="size-5" /></button>
        <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label={tr("Zoom")} className="h-1 flex-1 cursor-pointer accent-white" />
        <button onClick={() => zoomTo(zoom * 1.2)} aria-label={tr("Zoom in")} className="flex size-9 items-center justify-center rounded-full hover:bg-white/10"><ZoomIn className="size-5" /></button>
      </div>
    </div>,
    document.body,
  );
}

/** Même outil, nom plus général : photo de profil, logo de squad, NFT ou bannière. */
export const ImageCropper = BannerCropper;
