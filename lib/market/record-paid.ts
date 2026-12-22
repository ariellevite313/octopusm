/**
 * Enregistrement d'une mise déjà payée. L'argent est parti : on n'abandonne pas au premier échec.
 * La mise est gardée sur l'appareil jusqu'à la réponse du serveur ; si la page se ferme, l'envoi reprend à la visite suivante.
 */
export const REFUNDED_MSG = "Predictions had just closed. Your payment is back in your OM balance.";
const KEY = "om-paid-bets";
const MAX_AGE = 5 * 3600_000; // le serveur refuse une transaction de plus de 6 h
type Pending = { url: string; body: Record<string, unknown>; at: number };
export type RecordResult = { ok: true; refunded: boolean } | { ok: false; pending: boolean; error: string };

const read = (): Pending[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (l: Pending[]) => { try { if (l.length) localStorage.setItem(KEY, JSON.stringify(l.slice(-20))); else localStorage.removeItem(KEY); } catch { /* stockage indisponible */ } };
const sigOf = (p: Pending) => String(p.body.tx_signature);
const forget = (sig: string) => write(read().filter((p) => sigOf(p) !== sig));

/** À réessayer : transaction pas encore visible, serveur en panne, trop de demandes, session expirée. */
const retriable = (s: number) => s === 401 || s === 429 || s >= 500;

async function tryOnce(p: Pending): Promise<RecordResult> {
  try {
    const r = await fetch(p.url, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(p.body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string; refunded?: boolean };
    if (r.ok) { forget(sigOf(p)); return { ok: true, refunded: !!j.refunded }; }
    if (r.status === 409) { forget(sigOf(p)); return { ok: true, refunded: false }; } // déjà enregistrée par un essai précédent
    if (!retriable(r.status)) { forget(sigOf(p)); return { ok: false, pending: false, error: j.error ?? "Server error" }; }
    return { ok: false, pending: true, error: j.error ?? "Server error" };
  } catch { return { ok: false, pending: true, error: "Network error" }; }
}

export async function recordPaid(url: string, body: Record<string, unknown>, tries = 8, wait = 3000): Promise<RecordResult> {
  const p: Pending = { url, body, at: Date.now() };
  write([...read().filter((x) => sigOf(x) !== sigOf(p)), p]);
  let last: RecordResult = { ok: false, pending: true, error: "Network error" };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, wait));
    last = await tryOnce(p);
    if (last.ok || !last.pending) return last;
  }
  return { ok: false, pending: true, error: "Your payment is safe. It will be recorded automatically, keep this page or come back soon." };
}

/** À l'ouverture du site : termine les enregistrements interrompus. Renvoie le nombre de mises retrouvées. */
export async function resumePaid(): Promise<number> {
  const list = read().filter((p) => p?.body?.tx_signature && Date.now() - p.at < MAX_AGE);
  write(list);
  let done = 0;
  for (const p of list) if ((await tryOnce(p)).ok) done++;
  return done;
}
