"use client";
import { useEffect } from "react";
import { ipfsPath } from "@/lib/ipfs";

/** Partout sur le site : une image IPFS dont la passerelle ne répond plus est reprise par le serveur d'OM, une seule fois. */
export function ImageRescue() {
  useEffect(() => {
    const fix = (el: EventTarget | null, e?: Event) => {
      if (!(el instanceof HTMLImageElement) || el.dataset.rescued) return;
      const src = el.getAttribute("src") ?? "";
      // Petite version d'une photo impossible à faire : on montre l'originale
      if (src.startsWith("/_next/image?")) {
        const full = new URLSearchParams(src.slice(src.indexOf("?") + 1)).get("url");
        if (full) { el.dataset.rescued = "1"; e?.stopImmediatePropagation(); el.src = full; }
        return;
      }
      const p = /^(ipfs|https?):/i.test(src) ? ipfsPath(src) : null;
      if (!p) return;
      el.dataset.rescued = "1";
      e?.stopImmediatePropagation(); // la page ne doit pas encore la remplacer par une lettre
      el.style.visibility = "";
      el.src = `/api/img?u=${encodeURIComponent(`ipfs://${p}`)}`;
    };
    const on = (e: Event) => fix(e.target, e);
    document.addEventListener("error", on, true);
    // Images déjà en échec avant le démarrage de la page
    document.querySelectorAll("img").forEach((i) => { if (i.complete && !i.naturalWidth && i.getAttribute("src")) fix(i); });
    return () => document.removeEventListener("error", on, true);
  }, []);
  return null;
}
