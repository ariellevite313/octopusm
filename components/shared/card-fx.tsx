/**
 * Effets des cartes (wallet et profil), comme une vraie carte bancaire :
 * - Aurora : un dégradé qui coule lentement derrière la carte, avec un grain fin.
 * - HoloEmblem : un emblème gravé dans le métal, traversé par un reflet holographique.
 * Seules des transformations bougent (pas de repeinture à chaque image).
 */
import type { CSSProperties } from "react";

export function Aurora({ colors }: { colors: [string, string, string] }) {
  const v = { "--a1": colors[0], "--a2": colors[1], "--a3": colors[2] } as CSSProperties;
  return (
    <span aria-hidden className="wc-deco wc-aurora" style={v}>
      <i className="wc-blob wc-blob1" /><i className="wc-blob wc-blob2" /><i className="wc-blob wc-blob3" />
      <i className="wc-grain" />
    </span>
  );
}

/** Emblème gravé (le logo devient un relief dans le métal) avec le reflet holo qui le balaie. */
export function HoloEmblem({ src, style }: { src: string; style: CSSProperties }) {
  const m = { WebkitMaskImage: `url(${src})`, maskImage: `url(${src})` } as CSSProperties;
  return (
    <span aria-hidden className="wc-deco wc-emblem" style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="wc-emblem-img" />
      <span className="wc-holo" style={m}><i /></span>
    </span>
  );
}
