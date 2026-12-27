"use client";

import { useEffect, useRef, useState } from "react";
import { useHandle } from "@/components/profile/use-handle";
import { profilePath } from "@/lib/profile-link";
import { useRouter } from "next/navigation";
import { AdminRemove } from "@/components/admin/admin-remove";
import { Camera, Coins, Copy, Link2, MoreHorizontal, Share2, Trash2 } from "lucide-react";
import { ProfileShareSheet } from "@/components/profile/profile-share";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { Mirage } from "@/components/shared/mirage";
import { FollowListSheet, type FollowKind } from "@/components/profile/follow-list";
import { BannerCropper, type CropRect } from "@/components/profile/banner-cropper";
import { ProfileEditSheet } from "@/components/dashboard/profile-edit-sheet";
import { VIDEO_GIF_MAX_S, videoPoster, videoToGif } from "@/lib/video-gif";

type FollowInfo = { followers: number; following: number; is_following: boolean };

function useFollow(wallet: string) {
  return useQuery<FollowInfo>({
    queryKey: ["follow", wallet],
    queryFn: async () => {
      const r = await fetch(`/api/follow?wallet=${encodeURIComponent(wallet)}`, { cache: "no-store" });
      return r.json();
    },
    staleTime: 30_000,
  });
}

export function useIsMine(wallet: string) {
  const { walletAddress } = useAuth();
  return !!walletAddress && walletAddress.toLowerCase() === wallet.toLowerCase();
}

export function FollowButton({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const qc = useQueryClient();
  const { isAuthenticated } = useAuth();
  const mine = useIsMine(wallet);
  const { data } = useFollow(wallet);
  const [busy, setBusy] = useState(false);
  if (mine) return null;

  async function toggle() {
    if (!isAuthenticated) { window.dispatchEvent(new CustomEvent("open-wallet-connect")); return; }
    setBusy(true);
    const r = await fetch("/api/follow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wallet }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(tr(j.error ?? "Something went wrong")); return; }
    qc.setQueryData<FollowInfo>(["follow", wallet], (old) => ({
      followers: j.followers,
      following: old?.following ?? 0,
      is_following: j.is_following,
    }));
  }

  const on = !!data?.is_following;
  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`rounded-full px-5 py-2 text-sm font-bold transition-colors ${
        on ? "border border-border text-foreground hover:bg-muted" : "bg-foreground text-background hover:opacity-90"
      }`}
    >
      {on ? tr("btn:Following") : tr("Follow")}
    </button>
  );
}

export function FollowCounts({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const { data } = useFollow(wallet);
  // Gains « Chill ton sac » (affichés seulement s'il y en a)
  const [chill, setChill] = useState(0);
  const [list, setList] = useState<FollowKind | null>(null);
  useEffect(() => {
    if (wallet.startsWith("0x")) return;
    fetch(`/api/chill/earnings?wallet=${wallet}`).then((r) => r.json()).then((j) => setChill(Number(j.usd) || 0)).catch(() => {});
  }, [wallet]);
  return (
    <>
      {chill > 0 && <span><span className="num font-bold text-foreground">${chill < 1 ? chill.toFixed(3) : chill.toFixed(2)}</span> <span className="text-muted-foreground">{tr("earned with bags")}</span></span>}
      <button onClick={() => setList("followers")} className="hover:underline"><span className="font-bold text-foreground">{data?.followers ?? 0}</span> <span className="text-muted-foreground">{tr("Followers")}</span></button>
      <button onClick={() => setList("following")} className="hover:underline"><span className="font-bold text-foreground">{data?.following ?? 0}</span> <span className="text-muted-foreground">{tr("Following")}</span></button>
      {list && <FollowListSheet wallet={wallet} initial={list} onClose={() => setList(null)} />}
    </>
  );
}

/** Changement de bannière : choisi depuis le menu « … » de la bannière ; seul un petit indicateur s'affiche pendant l'envoi. */
export function BannerCamera({ wallet }: { wallet: string }) {
  const { tr } = useT();
  const router = useRouter();
  const mine = useIsMine(wallet);
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState<File | null>(null);
  // Vidéo de 6 s au plus : on recadre sa première image, puis elle devient un GIF animé
  const [video, setVideo] = useState<File | null>(null);
  useEffect(() => {
    const pick = () => ref.current?.click();
    window.addEventListener("open-banner-picker", pick);
    return () => window.removeEventListener("open-banner-picker", pick);
  }, []);
  if (!mine) return null;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (ref.current) ref.current.value = "";
    if (!f) return;
    if (f.type.startsWith("video/")) {
      if (f.size > 60 * 1024 * 1024) { toast.error(tr("The video is too heavy. Try a shorter one.")); return; }
      try {
        const { poster, duration } = await videoPoster(f);
        if (duration > VIDEO_GIF_MAX_S + 0.5) toast(tr("Only the first {n} seconds are kept", { n: VIDEO_GIF_MAX_S }));
        setVideo(f); setCrop(poster);
      } catch (err) { toast.error(tr((err as Error).message)); }
      return;
    }
    setVideo(null);
    setCrop(f);
  }

  async function fromVideo(v: File, rect: CropRect) {
    setBusy(true);
    const t = toast.loading(tr("Turning the video into a GIF..."));
    try {
      const gif = await videoToGif(v, { width: 900, height: 300, rect, maxBytes: 3.8 * 1024 * 1024 });
      toast.dismiss(t);
      await upload(new File([gif], "banner.gif", { type: "image/gif" }));
    } catch (err) { toast.dismiss(t); toast.error(tr((err as Error).message)); setBusy(false); }
  }

  async function upload(f: Blob, rect?: CropRect) {
    setBusy(true);
    const fd = new FormData();
    fd.append("file", f, f instanceof File ? f.name : "banner.jpg");
    if (rect) fd.append("crop", JSON.stringify(rect));
    const r = await fetch("/api/profile/banner", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast.error(tr(j.error ?? "Something went wrong")); return; }
    window.dispatchEvent(new CustomEvent("banner-updated", { detail: j.url ?? null }));
    router.refresh();
  }

  return (
    <>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm" className="hidden" onChange={onFile} />
      {crop && <BannerCropper file={crop} rectOnly={!!video} onCancel={() => { setCrop(null); setVideo(null); }} onDone={(b, rect) => { setCrop(null); if (video && rect) { const v = video; setVideo(null); void fromVideo(v, rect); } else void upload(b, rect); }} />}
      {busy && <span className="absolute bottom-3 right-3 z-20 flex size-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md"><Mirage className="size-4" /></span>}
    </>
  );
}

/** Bouton « … » rond en haut à droite de la bannière : copier l'adresse ou le lien du profil. */
export function ProfileMenu({ wallet, hasFeatured = false, name, hasBanner = false, username }: { wallet: string; hasFeatured?: boolean; name?: string; hasBanner?: boolean; username?: string | null }) {
  const { tr } = useT();
  const handle = useHandle(wallet, username ?? null);
  const router = useRouter();
  const mine = useIsMine(wallet);
  const [open, setOpen] = useState(false);
  const [share, setShare] = useState(false);

  async function copy(text: string, done: string) {
    setOpen(false);
    try { await navigator.clipboard.writeText(text); toast.success(tr(done)); } catch { toast.error(tr("Something went wrong")); }
  }

  return (
    <div className="absolute right-3 top-[calc(env(safe-area-inset-top)+12px)] z-20">
      <ProfileShareSheet wallet={wallet} username={handle} name={name ?? `${wallet.slice(0, 4)}…${wallet.slice(-4)}`} open={share} onClose={() => setShare(false)} />
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={tr("More")}
        className="flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65"
      >
        <MoreHorizontal className="size-5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute right-0 top-12 z-20 w-56 overflow-hidden rounded-2xl border border-border bg-card p-1 shadow-xl">
            <button onClick={() => copy(wallet, "Address copied")} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted">
              <Copy className="size-4 text-muted-foreground" />{tr("Copy address")}
            </button>
            <button onClick={() => copy(`${window.location.origin}${profilePath(wallet, handle)}`, "Link copied")} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted">
              <Link2 className="size-4 text-muted-foreground" />{tr("Copy profile link")}
            </button>
            <button onClick={() => { setOpen(false); setShare(true); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted">
              <Share2 className="size-4 text-muted-foreground" />{tr("Share profile")}
            </button>
            {mine && (
              <button onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent("open-banner-picker")); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted">
                <Camera className="size-4 text-muted-foreground" />{tr("Change banner")}
              </button>
            )}
            {mine && hasBanner && (
              <button onClick={async () => {
                setOpen(false);
                const r = await fetch("/api/profile/banner", { method: "DELETE" }).catch(() => null);
                if (!r?.ok) { toast.error(tr("Something went wrong")); return; }
                toast.success(tr("Banner removed"));
                window.dispatchEvent(new CustomEvent("banner-updated", { detail: null }));
                router.refresh();
              }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-down hover:bg-muted">
                <Trash2 className="size-4" />{tr("Remove banner")}
              </button>
            )}
            {mine && (
              <button onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent("open-featured-token-picker")); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground hover:bg-muted">
                <Coins className="size-4 text-muted-foreground" />{tr(hasFeatured ? "Change featured token" : "Add a featured token")}
              </button>
            )}
            {/* Admins seulement (le composant ne montre rien aux autres) */}
            <AdminRemove kind="wallet" id={wallet} name={name} label="Remove from leaderboards (admin)" onDone={() => setOpen(false)}
              className="!h-auto w-full !gap-3 !rounded-xl !border-0 !px-3 py-2.5 !text-sm !font-medium" />
          </div>
        </>
      )}
    </div>
  );
}

/** Son propre profil : bouton « Modifier le profil » (bannière, photo, noms), à la place de Suivre */
export function EditProfileButton({ wallet, banner }: { wallet: string; banner: string | null }) {
  const { tr } = useT();
  const mine = useIsMine(wallet);
  const [open, setOpen] = useState(false);
  if (!mine) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-10 items-center justify-center rounded-full border border-border px-5 text-[14px] font-bold text-foreground transition-colors hover:bg-muted">{tr("Edit profile")}</button>
      <ProfileEditSheet wallet={wallet} banner={banner} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
