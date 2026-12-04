/** Forme publique d'un marché de prédiction pour l'API développeurs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function publicMarket(m: any) {
  const options = (typeof m.options === "string" ? JSON.parse(m.options) : m.options ?? []) as { id: string; label?: string; name?: string }[];
  return {
    id: m.id, slug: m.slug, title: m.title, description: m.description ?? null, image: m.cover_image_src ?? null,
    category: m.category ?? null, status: m.status, token: m.bet_token ?? "usdc", closes_at: m.betting_closes_at ?? null,
    options: options.map((o) => ({ id: o.id, label: o.label ?? o.name ?? o.id })),
    total_pool_usdc: Number(m.total_pool_usdc ?? 0), predictions: Number(m.bet_count ?? 0),
    winning_option_id: m.winning_option_id ?? null, created_at: m.created_at,
    url: `https://omdot.fun/pools/${m.slug ?? m.id}`,
  };
}
