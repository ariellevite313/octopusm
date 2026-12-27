import { CLT_HREF } from "@/lib/clt";
import { T } from "@/lib/i18n-mark";


/** Liens secondaires (ex-menu « … »), affichés dans le menu ☰ du haut. */
export const MORE_ITEMS = [
  ...(CLT_HREF ? [{ label: "$CLT", description: T("Our partner token on Solana"), href: CLT_HREF, external: false }] : []),
  { label: T("Support"), description: T("Get help from the team"), href: "https://t.me/Omdotfun", external: true },
  { label: T("FAQ"), description: T("Frequently asked questions"), href: "/faq", external: false },
  { label: T("User guide"), description: T("Learn how to use OMdotfun"), href: "/guide", external: false },
  { label: T("Tutorial"), description: T("Video tutorials on Telegram"), href: "https://t.me/OmdotfunTuto", external: true },
  { label: T("ŌM Policy"), description: T("Rules, prohibitions, removals"), href: "/policy", external: false },
  { label: T("Privacy Policy"), description: T("How we handle your data"), href: "/privacy", external: false },
];
