/** « en ligne », « vu il y a 5 min », « vu aujourd'hui à 14:20 »… comme Telegram */
export const ONLINE_MS = 3 * 60_000;
type Tr = (s: string, v?: Record<string, string | number>) => string;

export function isOnline(iso: string | null | undefined) {
  return !!iso && Date.now() - new Date(iso).getTime() < ONLINE_MS;
}

export function lastSeen(iso: string | null | undefined, tr: Tr, lang?: string) {
  if (!iso) return tr("last seen recently");
  const d = new Date(iso), ms = Date.now() - d.getTime();
  if (ms < ONLINE_MS) return tr("online");
  if (ms < 3_600_000) return tr("last seen {n} min ago", { n: Math.max(1, Math.round(ms / 60_000)) });
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return tr("last seen today at {time}", { time });
  if (d.toDateString() === new Date(Date.now() - 86_400_000).toDateString()) return tr("last seen yesterday at {time}", { time });
  if (ms < 30 * 86_400_000) return tr("last seen {date}", { date: d.toLocaleDateString(lang || undefined, { month: "short", day: "numeric" }) });
  return tr("last seen a long time ago");
}
