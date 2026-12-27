"use client";

/**
 * Photo de profil avec ses effets (bordure gagnée en tradant, animation choisie, couronne, contour animé),
 * la même partout : posts, réponses, réponse mise en avant dans le fil.
 */
import { thumb } from "@/lib/thumb";
import { FrameWrap } from "@/components/profile/profile-flair";
import { ProfileAnim } from "@/components/profile/profile-anim";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { borderOf } from "@/lib/trade-borders";
import { animOf } from "@/lib/profile-anims";
import { avatarOr } from "@/lib/default-avatar";
import type { FrameId } from "@/lib/profile-cosmetics";

export type Flair = { frame?: FrameId | null; anim?: string | null; crown?: boolean; border?: string | null };

export function FlairAvatar({ src, size, flair, className = "" }: { src: string | null; size: number; flair?: Flair | null; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={thumb(avatarOr(src), size)} alt="" loading="lazy" decoding="async" style={{ width: size, height: size }} className={`shrink-0 rounded-full bg-muted object-cover ${className}`} />;
  const f = flair ?? {};
  if (borderOf(f.border)) return <TradeBorderWrap id={f.border} size={size}>{img}</TradeBorderWrap>;
  if (animOf(f.anim) || f.crown) return <ProfileAnim anim={animOf(f.anim)?.id ?? null} crown={!!f.crown} size={size}>{img}</ProfileAnim>;
  if (f.frame) return <FrameWrap frame={f.frame} small>{img}</FrameWrap>;
  return img;
}
