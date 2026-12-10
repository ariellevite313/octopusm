/** Liste des KOLs (nom, photo) chargée une seule fois par page, partagée entre l'activité et le graphique. */
export type KolInfo = { name: string | null; image: string | null; twitter: string | null };
let p: Promise<Map<string, KolInfo>> | null = null;

export function loadKols(): Promise<Map<string, KolInfo>> {
  if (!p) {
    p = fetch("/api/terminal/kols")
      .then((r) => (r.ok ? r.json() : { wallets: [] }))
      .then((j: { wallets?: ({ address: string } & Partial<KolInfo>)[] }) => new Map((j.wallets ?? []).map((w) => [w.address, { name: w.name ?? null, image: w.image ?? null, twitter: w.twitter ?? null }])))
      .catch(() => { p = null; return new Map(); });
  }
  return p;
}
