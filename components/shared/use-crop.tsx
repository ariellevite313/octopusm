"use client";
/**
 * Recadrer une image avant de l'envoyer : `const { crop, cropper } = useCrop()`, puis `await crop(file, { aspect: 1 })`
 * renvoie l'image recadrée (JPEG) ou null si on annule. Un GIF animé est rendu tel quel (l'animation serait perdue).
 * Une photo iPhone (HEIC) ou trop lourde est d'abord convertie. Placer `{cropper}` dans le rendu.
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { ImageCropper } from "@/components/profile/banner-cropper";
import { prepNftImage } from "@/lib/nft/prep-image";
import { useT } from "@/lib/i18n";

type Opts = { aspect?: number; outW?: number; round?: boolean; title?: string };
type Job = Opts & { file: File; done: (f: File | null) => void };

export function useCrop() {
  const { tr } = useT();
  const [job, setJob] = useState<Job | null>(null);
  const crop = useCallback(async (raw: File, o: Opts = {}): Promise<File | null> => {
    if (raw.type === "image/gif") return raw;
    let file: File;
    try { file = await prepNftImage(raw); } catch (e) { toast.error(tr((e as Error).message)); return null; }
    return new Promise((done) => setJob({ ...o, file, done }));
  }, [tr]);
  const cropper = job ? (
    <ImageCropper file={job.file} aspect={job.aspect ?? 1} outW={job.outW ?? ((job.aspect ?? 1) >= 2 ? 1500 : 1024)} round={job.round} title={job.title ?? ((job.aspect ?? 1) >= 2 ? "Edit banner" : "Edit image")}
      onCancel={() => { job.done(null); setJob(null); }}
      onDone={(b) => { job.done(new File([b], job.file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" })); setJob(null); }} />
  ) : null;
  return { crop, cropper };
}
