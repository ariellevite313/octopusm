/**
 * GET /api/og/trade/[wallet]?mint=…[&wide=1]
 * Carte de partage d'un trade (1080×1240) : cadre en verre incolore, OMDOTFUN, courbe avec les achats (B) et ventes (S),
 * gain réalisé + latent et pourcentage. N'importe qui peut partager la carte de n'importe quel wallet (activité publique).
 * wide=1 : version 1200×630 pour l'aperçu des liens (X, Telegram, WhatsApp…).
 */
import { limited } from "@/lib/limit";
import { tokenLogo } from "@/lib/og/token-logo";
import { getTradeCard } from "@/lib/trade-card";
import { chainMark, money, pnlCardResponse, remoteImage } from "@/lib/og/pnl-card";

export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  { const lim = await limited(req, "og-trade", 30); if (lim) return lim; }
  const { wallet } = await params;
  const url = new URL(req.url);
  const mint = (url.searchParams.get("mint") ?? "").trim();
  const load = () => (mint ? getTradeCard(decodeURIComponent(wallet), mint).catch(() => null) : Promise.resolve(null));
  let card = await load();
  if (mint && (!card || card.series.length < 2)) { await new Promise((r) => setTimeout(r, 1500)); card = (await load()) ?? card; }
  const [avatar, coin, chainLogo] = await Promise.all([
    remoteImage(card?.avatar ?? null, url.origin), tokenLogo(mint, card?.logo ?? null, url.origin), chainMark(card?.chain ?? "solana"),
  ]);
  const ready = !!card && card.series.length >= 2 && (!card.logo || !!coin) && (!card.avatar || !!avatar);
  return pnlCardResponse({
    name: card?.name ?? "Trader",
    avatar,
    badge: card?.open ? "Open" : "Closed",
    dateMs: card?.lastAt ?? Date.now(),
    chainLogos: [chainLogo],
    series: card?.series ?? [],
    candles: card?.candles,
    marks: (card?.trades ?? []).map((t) => ({ t: t.tsMs, side: t.side, usd: t.usd })),
    box: {
      logo: coin, title: card?.symbol ?? "TOKEN", verified: card?.verified, amount: card?.pnl ?? 0, pct: card ? card.pct : 0,
      // Comme les cartes des plateformes d'échange : montant investi, entrée moyenne (capitalisation), capitalisation actuelle
      details: card ? [
        { label: "Invested", value: money(card.bought) },
        ...(card.mcap && card.price ? (() => {
          const boughtTok = card.trades.filter((t) => t.side === "buy").reduce((s, t) => s + t.tokens, 0);
          const avg = boughtTok > 0 ? (card.bought / boughtTok) * (card.mcap / card.price) : null;
          return [...(avg ? [{ label: "Avg. entry", value: money(avg) }] : []), { label: "Current", value: money(card.mcap) }];
        })() : []),
      ] : undefined,
    },
  }, { wide: url.searchParams.get("wide") === "1", ready });
}
