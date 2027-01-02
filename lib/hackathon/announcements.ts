/** Annonces du hackathon : quoi envoyer et quand. Fonctions pures (la base est lue ailleurs). */
import { HACKATHON } from "./config";

export type Plan = { series: string; key: string; template: string; vars: Record<string, string | number>; href: string; publishAt: string };

const DAY = 86_400_000;
const OPEN = Date.parse(HACKATHON.openSince);
/** Le lundi de la semaine en cours (UTC). */
const monday = (ms: number) => { const d = Math.floor(ms / DAY); return (d - ((d + 3) % 7)) * DAY; };

/** Ce qui doit exister à cet instant. L'insertion est idempotente (series + key uniques). */
export function plannedAnnouncements(nowMs: number, ctx: { topProject?: string | null; registered?: number; rewarded?: { id: string; name: string; amountUsd: number }[] }): Plan[] {
  if (nowMs < OPEN) return [];
  const now = new Date(nowMs).toISOString();
  const out: Plan[] = [{ series: "hackathon-milestone", key: "no_end_date", template: "no_end", vars: {}, href: "/hackathon", publishAt: now }];
  // Un projet diplômé reçoit sa récompense
  for (const r of ctx.rewarded ?? []) out.push({ series: "hackathon-milestone", key: `reward_${r.id}`, template: "reward", vars: { name: r.name, amount: r.amountUsd }, href: `/hackathon/squad/${r.id}`, publishAt: now });
  // Un seul rappel par semaine, le lundi (il remplace celui d'avant)
  const week = monday(nowMs);
  if (week > OPEN && ctx.topProject) {
    out.push({ series: "hackathon-daily", key: `week_${new Date(week).toISOString().slice(0, 10)}`, template: "weekly", vars: { top: ctx.topProject, n: ctx.registered ?? 0 }, href: "/hackathon/classement", publishAt: now });
  }
  return out;
}

type Tr = (s: string, v?: Record<string, string | number>) => string;

/** Texte d'une annonce, dans la langue de l'utilisateur. */
export function renderAnnouncement(template: string, vars: Record<string, string | number>, tr: Tr): { title: string; body: string; cta: string } {
  const title = tr("OM Builders Hackathon");
  const cta = tr("See the hackathon");
  switch (template) {
    case "omero_post": return { title: "Omero", cta: tr("See the post"), body: String(vars.excerpt ?? "") };
    case "no_end": return { title, cta, body: tr("The hackathon now stays open, with no end date. Every project that graduates gets back half of the fees its token brought to OM.") };
    case "reward": return { title, cta, body: tr("{name} graduated and earned {amount} USDC.", { name: String(vars.name ?? ""), amount: Number(vars.amount ?? 0).toFixed(2) }) };
    case "weekly": return { title, cta, body: tr("Leading project this week: {top}. Projects registered: {n}.", { top: String(vars.top ?? ""), n: vars.n ?? 0 }) };
    default: return { title, cta, body: tr("The hackathon is open. Apply, or vote for a project by buying its token.") };
  }
}
