/**
 * Token recommandé par un wallet (logo affiché à côté du nom, lien vers sa page OMdotfun).
 * Tolère l'absence de la colonne avant la migration.
 */
/** kind "squad" : une squad choisie à la place d'un token (ticker = nom de la squad). */
export type FeaturedToken = { id: string; ticker: string; logo: string | null; href: string; kind?: "token" | "squad" };

const LIVE = ["active", "graduating", "graduated"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getFeaturedTokens(admin: any, addresses: string[]): Promise<Map<string, FeaturedToken>> {
  const out = new Map<string, FeaturedToken>();
  const addrs = [...new Set(addresses.filter(Boolean))];
  if (addrs.length === 0) return out;
  // Squads choisies (colonne featured_squad_id : migration 20270131)
  try {
    const { data: sw, error: se } = await admin.from("wallets").select("address, featured_squad_id").in("address", addrs).not("featured_squad_id", "is", null);
    if (!se && sw?.length) {
      const ids = [...new Set((sw as { featured_squad_id: string }[]).map((w) => w.featured_squad_id))];
      const { data: qs } = await admin.from("squads").select("id, name, logo_url, hidden").in("id", ids);
      const byId = new Map<string, FeaturedToken>();
      for (const q of (qs ?? []) as { id: string; name: string; logo_url: string | null; hidden: boolean | null }[]) if (!q.hidden) byId.set(q.id, { id: q.id, ticker: q.name, logo: q.logo_url, href: `/squads/${q.id}`, kind: "squad" });
      for (const w of sw as { address: string; featured_squad_id: string }[]) { const q = byId.get(w.featured_squad_id); if (q) out.set(w.address, q); }
    }
  } catch { /* colonne absente avant migration */ }
  try {
    const { data: ws, error } = await admin.from("wallets").select("address, featured_token_id").in("address", addrs).not("featured_token_id", "is", null);
    if (error || !ws?.length) return out;
    const ids = [...new Set((ws as { featured_token_id: string }[]).map((w) => w.featured_token_id))];
    const { data: ts } = await admin.from("launchpad_tokens").select("id, ticker, logo_url, mint_address, status, is_hidden").in("id", ids);
    const byId = new Map<string, FeaturedToken>();
    for (const t of (ts ?? []) as { id: string; ticker: string; logo_url: string | null; mint_address: string | null; status: string; is_hidden: boolean | null }[]) {
      if (t.is_hidden || !LIVE.includes(t.status)) continue;
      byId.set(t.id, { id: t.id, ticker: t.ticker, logo: t.logo_url, href: `/launchpad/${t.mint_address ?? t.id}` });
    }
    for (const w of ws as { address: string; featured_token_id: string }[]) {
      const t = byId.get(w.featured_token_id);
      if (t && !out.has(w.address)) out.set(w.address, t);
    }
  } catch { /* colonne absente avant migration */ }
  return out;
}
