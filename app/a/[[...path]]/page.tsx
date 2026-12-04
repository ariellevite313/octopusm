/**
 * /a/<chemin> : le même lien qu'omdot.fun/<chemin>, mais avec l'animation d'OMdotfun en aperçu
 * (vidéo pour Discord, Telegram, Facebook… et son image pour les autres). Un visiteur est envoyé tout de suite
 * sur la vraie page ; les robots des réseaux, qui ne lancent pas de JavaScript, lisent l'aperçu animé.
 */
import type { Metadata } from "next";
import { AnimRedirect } from "./redirect";

type Props = { params: Promise<{ path?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const SITE = "https://omdot.fun";
/** Chemin interne sûr (lettres, chiffres, tirets…) et seulement le code de parrainage en paramètre */
function target(path: string[] | undefined, sp: Record<string, string | string[] | undefined>) {
  const p = (path ?? []).filter((x) => /^[\w.\-~%]{1,120}$/.test(x)).slice(0, 6).join("/");
  const ref = typeof sp.ref === "string" && /^[\w-]{1,40}$/.test(sp.ref) ? `?ref=${sp.ref}` : "";
  return `/${p}${ref}`;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const to = target((await params).path, await searchParams);
  const title = "OMdotfun | Prediction markets & token launchpad";
  const description = "Trade real-world events and launch tokens in minutes. Prediction markets and a token launchpad on Solana and Arc.";
  return {
    title, description,
    robots: { index: false },
    alternates: { canonical: `${SITE}${to.split("?")[0]}` },
    openGraph: {
      type: "video.other", url: `${SITE}${to}`, title, description, siteName: "OMdotfun",
      images: [{ url: `${SITE}/share/omdot-anim.jpg`, width: 1200, height: 630, alt: "OMdotfun" }],
      videos: [{ url: `${SITE}/share/omdot-anim.mp4`, secureUrl: `${SITE}/share/omdot-anim.mp4`, type: "video/mp4", width: 736, height: 416 }],
    },
    twitter: { card: "summary_large_image", title, description, images: [`${SITE}/share/omdot-anim.jpg`] },
  };
}

export default async function AnimLink({ params, searchParams }: Props) {
  const to = target((await params).path, await searchParams);
  return <AnimRedirect to={to} />;
}
