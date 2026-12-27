"use client";

/**
 * Modification du profil, ouverte en touchant sa photo ou son nom dans le wallet :
 * changer la photo (on touche la photo), le nom affiché, le nom d'utilisateur et le compte X,
 * puis le niveau, l'Omero Map et les animations. Reprend aussi les liens de l'ancien panneau « Mon wallet ».
 */
import { thumb } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import { referralUrl } from "@/lib/referral-link";
import { videoPoster, videoToGif } from "@/lib/video-gif";
import { prepNftImage } from "@/lib/nft/prep-image";
import { ImageCropper, type CropRect } from "@/components/profile/banner-cropper";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, ChevronRight, X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";
import { LevelsPanel } from "@/components/profile/levels-sheet";
import { BordersSheet } from "@/components/profile/borders-sheet";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { getDrawerStats, getWalletProfile, updateWalletProfile, uploadAvatar } from "@/services/wallet-service";

const field = "h-12 w-full rounded-2xl bg-muted/60 px-4 text-[15px] outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-foreground/15";

/** `banner` donné (page profil) : la bannière se change ici aussi, indépendamment de la photo. */
export function ProfileEditSheet({ wallet, open, onClose, banner: bannerIn }: { wallet: string; open: boolean; onClose: () => void; banner?: string | null }) {
  const { tr } = useT();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const file = useRef<HTMLInputElement>(null);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [crop, setCrop] = useState<{ file: File; video?: File } | null>(null);
  const [username, setUsername] = useState("");
  const [display, setDisplay] = useState("");
  const [xh, setXh] = useState("");
  const [gh, setGh] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [ref, setRef] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [borders, setBorders] = useState(false);
  const withBanner = bannerIn !== undefined;
  const [banner, setBanner] = useState<string | null>(bannerIn ?? null);
  useEffect(() => { setBanner(bannerIn ?? null); }, [bannerIn]);
  useEffect(() => {
    const on = (e: Event) => setBanner((e as CustomEvent<string | null>).detail ?? null);
    window.addEventListener("banner-updated", on);
    return () => window.removeEventListener("banner-updated", on);
  }, []);
  async function removeBanner() {
    const r = await fetch("/api/profile/banner", { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error(tr("Something went wrong")); return; }
    setBanner(null);
    toast.success(tr("Banner removed"));
    router.refresh();
  }

  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    getWalletProfile(wallet).then((p) => {
      setAvatar(p?.avatar_src ?? null);
      setUsername(p?.username ?? "");
      setDisplay(p?.display_name ?? "");
      setXh(p?.twitter_handle ?? "");
      setGh(p?.github_handle ?? "");
      setLoaded(true);
    });
    getDrawerStats().then((s) => setRef(s.referral_code ?? null));
  }, [open, wallet]);

  if (!open || typeof document === "undefined") return null;

  // Photo choisie : d'abord recadrée (rond), puis envoyée. GIF animé : la zone est découpée par le serveur.
  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.type.startsWith("video/")) {
      try { const p = await videoPoster(f); setCrop({ file: p.poster, video: f }); } catch (err) { toast.error(tr((err as Error).message)); }
      return;
    }
    try { setCrop({ file: f.type === "image/gif" ? f : await prepNftImage(f) }); } catch (err) { toast.error(tr((err as Error).message)); }
  }

  async function cropped(blob: Blob, rect?: CropRect) {
    const c = crop; setCrop(null);
    if (!c) return;
    setUploading(true);
    let file: File = c.file;
    let gifRect: CropRect | undefined;
    if (c.video && rect) {
      const t = toast.loading(tr("Turning the video into a GIF..."));
      try { file = new File([await videoToGif(c.video, { width: 240, height: 240, rect, maxBytes: 1.9 * 1024 * 1024 })], "avatar.gif", { type: "image/gif" }); toast.dismiss(t); }
      catch (err) { toast.dismiss(t); setUploading(false); toast.error(tr((err as Error).message)); return; }
    } else if (c.file.type === "image/gif") gifRect = rect;
    else file = new File([blob], "avatar.jpg", { type: "image/jpeg" });
    const r = await uploadAvatar(file, wallet, gifRect);
    setUploading(false);
    if ("error" in r) { toast.error(tr(r.error)); return; }
    setAvatar(r.url);
    toast.success(tr("Avatar updated"));
    router.refresh();
  }

  async function save() {
    setSaving(true);
    const r = await updateWalletProfile(wallet, { username: username.trim() || undefined, display_name: display.trim() || undefined, twitter_handle: xh.trim() || undefined, github_handle: gh.trim() });
    setSaving(false);
    if (r.error) { toast.error(tr(r.error)); return; }
    toast.success(tr("Profile updated"));
    router.refresh();
  }

  async function invite() {
    if (!ref) return;
    await navigator.clipboard.writeText(referralUrl(ref));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const row = "flex h-12 items-center justify-between rounded-2xl bg-muted/60 px-4 text-[15px] font-semibold transition-colors hover:bg-muted";

  return createPortal(
    <>
    {crop && <ImageCropper file={crop.file} aspect={1} outW={800} round title="Edit photo" rectOnly={!!crop.video} onCancel={() => setCrop(null)} onDone={(b, r) => void cropped(b, r)} />}

    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className="max-h-[92vh] w-full max-w-md overflow-y-auto scrollbar-none rounded-t-[28px] border-t border-border bg-background px-4 pb-8 pt-3 md:rounded-[28px] md:border">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[18px] font-bold">{tr("Edit profile")}</span>
          <button onClick={onClose} aria-label={tr("Close")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
        </div>

        {!loaded ? <div className="flex justify-center py-12"><Mirage className="size-5 text-muted-foreground" /></div> : (
          <>
            {/* Bannière et photo, chacune avec son bouton (comme sur X) */}
            {withBanner && (
              <div className="relative -mx-4 mb-14">
                <div className="profile-banner relative aspect-[3/1] w-full bg-muted bg-cover bg-center" style={banner ? { backgroundImage: `url(${banner})` } : undefined}>
                  <div className="absolute inset-0 flex items-center justify-center gap-3 bg-black/25">
                    <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-banner-picker"))} aria-label={tr("Change banner")} className="flex size-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/70"><Camera className="size-5" /></button>
                    {banner && <button type="button" onClick={removeBanner} aria-label={tr("Remove banner")} className="flex size-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/70"><X className="size-5" /></button>}
                  </div>
                </div>
                <button type="button" onClick={() => file.current?.click()} disabled={uploading} aria-label={tr("Change photo")} className="absolute -bottom-11 left-4 rounded-full ring-4 ring-background disabled:opacity-60">
                  {avatar
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={thumb(avatar, 84)} alt="" className="size-[84px] rounded-full object-cover" />
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src="/omdot-icon.png" alt="" className="size-[84px] rounded-full bg-muted object-cover p-3" />}
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/35 text-white">{uploading ? <Mirage className="size-5" /> : <Camera className="size-5" />}</span>
                </button>
                <input ref={file} type="file" accept="image/*,video/mp4,video/quicktime,video/webm" className="hidden" onChange={pickPhoto} />
              </div>
            )}
            {!withBanner && (
            <div className="flex flex-col items-center">
              <button type="button" onClick={() => file.current?.click()} disabled={uploading} aria-label={tr("Change photo")} className="relative rounded-full disabled:opacity-60">
                {avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={thumb(avatar, 96)} alt="" className="size-24 rounded-full object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src="/omdot-icon.png" alt="" className="size-24 rounded-full bg-muted object-cover p-3" />}
                {uploading && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40"><Mirage className="size-5 text-white" /></span>}
              </button>
              <button type="button" onClick={() => file.current?.click()} disabled={uploading} className="mt-2 text-[14px] font-bold text-foreground">{tr("Change photo")}</button>
              <input ref={file} type="file" accept="image/*,video/mp4,video/quicktime,video/webm" className="hidden" onChange={pickPhoto} />
            </div>

            )}

            {/* Bordures d'avatar gagnées en tradant sur OM */}
            <button onClick={() => setBorders(true)} className="mt-5 flex w-full items-center gap-3.5 rounded-2xl bg-muted/60 p-3.5 text-left">
              <span className="flex size-11 shrink-0 items-center justify-center"><TradeBorderWrap id="legend" size={34}><span className="block size-[34px] rounded-full bg-gradient-to-br from-[#ffb066] to-[#ff7a1a]" /></TradeBorderWrap></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">{tr("Unlock avatar borders")}</span>
                <span className="block text-[13px] text-muted-foreground">{tr("Trade on OM to earn them")}</span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" />
            </button>
            {borders && <BordersSheet avatar={avatar} onClose={() => setBorders(false)} />}

            {/* Noms et compte X */}
            <div className="mt-5 space-y-3">
              <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-muted-foreground">{tr("Display name")}</span>
                <input value={display} onChange={(e) => setDisplay(e.target.value)} placeholder={tr("Display name")} className={field} /></label>
              <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-muted-foreground">{tr("Username")}</span>
                <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="@username" className={field} /></label>
              <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-muted-foreground">{tr("Twitter / X handle")}</span>
                <input value={xh} onChange={(e) => setXh(e.target.value)} placeholder="@yourhandle" className={field} /></label>
              <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-muted-foreground">GitHub</span>
                <input value={gh} onChange={(e) => setGh(e.target.value)} placeholder="github.com/username" className={field} autoCapitalize="off" autoCorrect="off" /></label>
              <button onClick={save} disabled={saving} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-foreground text-[15px] font-bold text-background disabled:opacity-60">
                {saving && <Mirage className="size-4" />}{tr("Save")}
              </button>
            </div>

            {/* Niveau, Omero Map et animations */}
            <p className="mb-3 mt-7 text-[16px] font-bold">{tr("Levels")}</p>
            <LevelsPanel wallet={wallet} avatar={avatar} />

            {/* Liens de l'ancien panneau « Mon wallet » */}
            <div className="mt-7 space-y-2">
              <Link href={`/profile/${wallet}`} onClick={onClose} className={row}>{tr("My profile")}</Link>
              <button onClick={invite} disabled={!ref} className={`${row} w-full disabled:opacity-50`}>{copied ? tr("Copied!") : tr("Invite")}</button>
              <Link href="/dashboard/pools" onClick={onClose} className={row}>{tr("Create a market")}</Link>
              {isAdmin && <Link href="/admin" onClick={onClose} className={row}>{tr("Admin Panel")}</Link>}
            </div>
          </>
        )}
      </div>
    </div>
    </>,
    document.body,
  );
}
