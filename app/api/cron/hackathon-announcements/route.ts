/**
 * GET /api/cron/hackathon-announcements, une fois par heure.
 * Crée les annonces dues (hackathon sans fin, projet récompensé, rappel de la semaine). Idempotent : une annonce
 * existe une seule fois par (series, key). Sécurisé par CRON_SECRET (bearer).
 * Une fois par jour, applique aussi la règle des ambassadeurs (2 mois sans nouvelle personne) : cette tâche tourne déjà
 * chaque heure sur le serveur, rien à ajouter au crontab.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { loadBoard } from "@/lib/hackathon/leaderboard";
import { plannedAnnouncements } from "@/lib/hackathon/announcements";
import { cronDenied } from "@/lib/auth/cron";
import { rateHit } from "@/lib/rate-limit";
import { checkInactiveAmbassadors } from "@/lib/ambassador-inactivity";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = cronDenied(req);
  if (denied) return denied;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;
  if (await rateHit("cron:ambassador-inactivity", 1, 23 * 3_600_000)) {
    try { const r = await checkInactiveAmbassadors(db); if (r.warned.length || r.ended.length) console.log("[ambassadors] inactivity", r.warned.length, "warned,", r.ended.length, "ended"); }
    catch (e) { console.error("[ambassadors] inactivity", e instanceof Error ? e.message : e); }
  }
  let ctx: Parameters<typeof plannedAnnouncements>[1] = {};
  try {
    const b = await loadBoard(db);
    ctx = { topProject: b.rows[0]?.name ?? null, registered: b.registered, rewarded: b.rows.filter((r) => r.prizeUsd !== null).map((r) => ({ id: r.projectId, name: r.name, amountUsd: r.prizeUsd as number })) };
  } catch { /* le rappel attend la prochaine heure */ }

  const plans = plannedAnnouncements(Date.now(), ctx);
  let created = 0;
  for (const p of plans) {
    const { error, data } = await db.from("announcements")
      .upsert({ series: p.series, key: p.key, template: p.template, vars: p.vars, href: p.href, publish_at: p.publishAt }, { onConflict: "series,key", ignoreDuplicates: true })
      .select("id");
    if (error) console.error("[hackathon-announcements]", error.message);
    else if ((data ?? []).length > 0) created++;
  }
  return NextResponse.json({ planned: plans.length, created });
}
