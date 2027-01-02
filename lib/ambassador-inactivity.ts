/**
 * Règle des ambassadeurs : sans nouvelle personne inscrite avec son lien pendant 2 mois, l'avantage s'arrête
 * (retour à la part normale, badge retiré, place libérée pour le prochain appel). Un avertissement part 14 jours avant.
 * Un ambassadeur permanent n'est jamais concerné. Les gains déjà obtenus restent à lui. Il peut se représenter au prochain appel.
 */
export const AMBASSADOR_INACTIVE_MONTHS = 2;
export const AMBASSADOR_WARN_DAYS = 14;
const DAY = 86_400_000;

/** Date limite : 2 mois après la dernière personne amenée, ou après la nomination si personne n'est encore venu. */
export function inactiveOn(approvedAt: string, lastReferralAt: string | null): number {
  const d = new Date(Math.max(Date.parse(approvedAt), lastReferralAt ? Date.parse(lastReferralAt) : 0));
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + AMBASSADOR_INACTIVE_MONTHS);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 décembre + 2 mois = 28 février, pas 3 mars
  return d.getTime();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Amb = { wallet: string; approved_at: string; warned_at?: string | null; permanent?: boolean };

/** Dernière personne amenée par ce wallet (null : aucune). Une erreur de lecture remonte : on ne retire jamais quelqu'un sur un doute. */
export async function lastReferral(db: Db, wallet: string): Promise<string | null> {
  const { data, error } = await db.from("referrals").select("created_at").ilike("referrer_wallet", wallet).order("created_at", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return (data as { created_at: string }[] | null)?.[0]?.created_at ?? null;
}

export async function checkInactiveAmbassadors(db: Db, now = Date.now()): Promise<{ warned: string[]; ended: string[] }> {
  const out = { warned: [] as string[], ended: [] as string[] };
  const { data, error } = await db.from("ambassadors").select("wallet, approved_at, warned_at, permanent").eq("active", true);
  if (error) throw new Error(error.message); // migration 20270163 pas encore passée : rien ne change
  for (const a of (data ?? []) as Amb[]) {
    if (a.permanent) continue;
    const limit = inactiveOn(a.approved_at, await lastReferral(db, a.wallet));
    const note = (state: string) => db.from("notifications").insert({ wallet: a.wallet, kind: "ambassador", actor: a.wallet, data: { state, until: new Date(limit).toISOString() } });
    const warned = a.warned_at ? Date.parse(a.warned_at) : 0;
    const warnedForThis = warned >= limit - AMBASSADOR_WARN_DAYS * DAY - DAY;
    if (now >= limit && warnedForThis && now - warned >= AMBASSADOR_WARN_DAYS * DAY) {
      const { data: off, error: e } = await db.from("ambassadors").update({ active: false, warned_at: null }).eq("wallet", a.wallet).eq("active", true).select("wallet");
      if (e || !off?.length) continue;
      // « rejected » et non « removed » : il pourra répondre au prochain appel
      await db.from("ambassador_applications").update({ status: "rejected", decided_at: new Date(now).toISOString(), note: "No new person in 2 months" }).eq("wallet", a.wallet);
      await note("ended");
      out.ended.push(a.wallet);
    } else if (!warnedForThis && now >= limit - AMBASSADOR_WARN_DAYS * DAY) {
      // Toujours 14 jours d'avance, même si la date est déjà passée au moment où la règle se met en marche
      const { error: e } = await db.from("ambassadors").update({ warned_at: new Date(now).toISOString() }).eq("wallet", a.wallet);
      if (e) continue;
      const end = Math.max(limit, now + AMBASSADOR_WARN_DAYS * DAY);
      await db.from("notifications").insert({ wallet: a.wallet, kind: "ambassador", actor: a.wallet, data: { state: "warning", until: new Date(end).toISOString() } });
      out.warned.push(a.wallet);
    }
  }
  return out;
}
