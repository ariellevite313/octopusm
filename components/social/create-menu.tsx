"use client";

import dynamic from "next/dynamic";
import { CoinsIcon } from "@/components/shared/coins-icon";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, FileText, Gem, ImagePlus, PenLine, X } from "lucide-react";
import { ChillComposer } from "./chill";
import { Silicone } from "@/components/shared/silicone";
import { PawIcon } from "@/components/shared/paw-icon";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { ComposeModal } from "./compose-modal";
import type { FeedPost } from "@/lib/social/posts";

// Chargé à l'ouverture : il apporte les librairies de paiement
const CreatePoolModal = dynamic(() => import("@/components/pools/create-pool-modal").then((m) => m.CreatePoolModal), { ssr: false });

/** Bouton patte : ouvre 6 bulles en arc autour de lui (Publier, Article, Chill, Pool, Token, NFT), comme sur X. */
export function CreateMenu({ onPosted }: { onPosted: (p: FeedPost) => void }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [compose, setCompose] = useState(false);
  const [pool, setPool] = useState(false);
  const [chill, setChill] = useState(false);

  // Bouton « Publier » de la barre latérale (ordinateur)
  useEffect(() => {
    const h = () => { if (!isAuthenticated) window.dispatchEvent(new CustomEvent("open-wallet-connect")); else setCompose(true); };
    window.addEventListener("open-compose", h);
    // Indique au lanceur global que ce menu gere deja « Publier » sur cette page
    const w = window as unknown as { __omCompose?: number };
    w.__omCompose = (w.__omCompose ?? 0) + 1;
    return () => { window.removeEventListener("open-compose", h); w.__omCompose = Math.max(0, (w.__omCompose ?? 1) - 1); };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);

  function go(kind: "post" | "article" | "bag" | "pool" | "token" | "nft") {
    setOpen(false);
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    if (kind === "post") setCompose(true);
    else if (kind === "article") router.push("/article/new");
    else if (kind === "bag") setChill(true);
    else if (kind === "pool") setPool(true);
    else if (kind === "nft") router.push("/nft?tab=create");
    else router.push("/launchpad/create");
  }

  // Quart de cercle autour du bouton, du haut vers la gauche
  const items = [
    { k: "post" as const, icon: PenLine, title: tr("Post") },
    { k: "article" as const, icon: FileText, title: tr("Article") },
    { k: "bag" as const, icon: Gem, title: "Chill" },
    { k: "pool" as const, icon: BarChart3, title: tr("Pool") },
    { k: "token" as const, icon: CoinsIcon, title: tr("Token") },
    { k: "nft" as const, icon: ImagePlus, title: tr("NFT") },
  ];
  // Bulles sans texte, en 3 lignes sur 2 colonnes au-dessus du bouton (Post, Article / Chill, Pool / Token, NFT)
  const pos = items.map((_, i) => ({ x: i % 2 === 0 ? -72 : 0, y: -(86 + (2 - Math.floor(i / 2)) * 68) }));

  return (
    <>
      <button
        onClick={() => {
          // Fil en plein écran : un toucher fait revenir le haut et le menu du bas
          const root = document.documentElement;
          if (root.dataset.chrome === "hidden") root.dataset.chrome = "shown";
          setOpen((v) => !v);
        }}
        aria-label={tr(open ? "Close" : "Create")}
        data-tour="create"
        className="chrome-fab fixed bottom-28 right-4 z-[48] size-14 rounded-full text-foreground md:bottom-8 md:right-8"
      >
        {/* Silicone transparent : la patte s'enfonce sous le doigt puis rebondit */}
        <Silicone className="rounded-full border border-black/10 bg-white/35 shadow-[0_8px_32px_rgba(0,0,0,0.28),inset_0_1px_1px_rgba(255,255,255,0.65),inset_0_-2px_6px_rgba(255,255,255,0.12)] backdrop-blur-[18px] backdrop-saturate-150 dark:border-white/30 dark:bg-white/10">
          {open ? <X className="size-7" strokeWidth={2.4} /> : <PawIcon glass className="size-[30px]" />}
        </Silicone>
      </button>

      {open && <div className="fixed inset-0 z-[46] bg-black/60" onClick={() => setOpen(false)} aria-hidden />}
      {/* Les bulles partent du centre du bouton et s'ouvrent en arc */}
      <div className="chrome-fab pointer-events-none fixed bottom-28 right-4 z-[47] size-14 md:bottom-8 md:right-8">
        {items.map(({ k, icon: Icon, title }, i) => (
          <button
            key={k}
            onClick={() => go(k)}
            tabIndex={open ? 0 : -1}
            aria-hidden={!open}
            aria-label={title}
            className={`absolute left-1/2 top-1/2 flex flex-col items-center gap-1.5 transition-all duration-300 ease-out ${open ? "pointer-events-auto opacity-100" : "opacity-0"}`}
            style={{
              transform: open ? `translate(calc(-50% + ${pos[i].x}px), calc(-50% + ${pos[i].y}px)) scale(1)` : "translate(-50%, -50%) scale(0.3)",
              transitionDelay: open ? `${i * 35}ms` : "0ms",
            }}
          >
            <span className="flex size-[52px] items-center justify-center rounded-full bg-white text-black shadow-[0_6px_20px_rgba(0,0,0,0.35)] active:scale-95 dark:bg-black dark:text-white dark:ring-1 dark:ring-white/20"><Icon className="size-[22px]" strokeWidth={2.2} /></span>
          </button>
        ))}
      </div>

      {chill && <ChillComposer onClose={() => setChill(false)} />}
      {compose && <ComposeModal onClose={() => setCompose(false)} onPosted={onPosted} />}
      {pool && (
        <CreatePoolModal
          onClose={() => setPool(false)}
          onCreated={(m) => { setPool(false); router.push(`/pools/${m.slug ?? m.id}`); }}
        />
      )}
    </>
  );
}
