"use client";
/** « Ajouter aux favoris » sur un sticker ou un GIF reçu (messages, posts) : il apparaît ensuite dans la rangée Favoris. */
import { Star } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { GIPHY_RE } from "@/lib/social/posts";

export const isSavableSticker = (url: string) => GIPHY_RE.test(url);

export async function saveSticker(url: string, tr: (s: string) => string): Promise<boolean> {
  const r = await fetch("/api/stickers/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (r?.status === 401) { toast.error(tr("Connect your wallet first")); return false; }
  if (!r?.ok) { toast.error(tr((j as { error?: string }).error ?? "Something went wrong")); return false; }
  toast.success(tr("Added to favorite stickers"));
  return true;
}

export function SaveStickerRow({ url, onDone }: { url: string; onDone?: () => void }) {
  const { tr } = useT();
  if (!isSavableSticker(url)) return null;
  return (
    <button onClick={() => { void saveSticker(url, tr).then(() => onDone?.()); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] hover:bg-muted">
      <Star className="size-5" />{tr("Add to favorite stickers")}
    </button>
  );
}
