/**
 * Calcul des chiffres du classement (votes, volume, holders). Trois déclencheurs, le classement ne dépend plus du seul cron :
 *  - le cron hackathon-stats ;
 *  - l'ouverture du classement, quand les chiffres ont plus de 5 minutes ;
 *  - chaque achat ou vente enregistré, pour le projet concerné.
 */
import { selfUrl } from "@/lib/self-url";
import { arcBalances } from "@/lib/holders";
import { HACKATHON, HACKATHON_WINDOW, hackathonPhase } from "./config";
import { RULES, PLATFORM_RATE } from "./rules";
import { loadTrades, summarize } from "./ledger";
import { lockReward } from "./rewards";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Project = { id: string; token_id: string; team_wallets: string[]; applicant: string };
type Tok = { id: string; chain: string | null; mint_address: string | null; arc_launch_id: string | null; sol_fee_tier: string | null; volume_total_usd: number | null; volume_24h_usd: number | null; hackathon_baseline_volume: number | null; creator_wallet: string | null; status: string | null };

const HOLDER_BATCH = 12;
const STALE_MS = 5 * 60_000;
const PROJECT = "id, token_id, team_wallets, applicant";
const TOKEN = "id, chain, mint_address, arc_launch_id, sol_fee_tier, volume_total_usd, volume_24h_usd, hackathon_baseline_volume, creator_wallet, status";
const norm = (w: string) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w);

async function refreshProject(db: Db, p: Project, t: Tok, withHolders: boolean): Promise<boolean> {
  const win = HACKATHON_WINDOW;
  const origin = selfUrl();
  const team = new Set([...(p.team_wallets ?? []), p.applicant, t.creator_wallet ?? ""].filter(Boolean).map(norm));
  const trades = await loadTrades(db, t);
  const s = summarize(trades, team, win);

  const isArc = t.chain === "arc";
  // Solana : volume total du token depuis l'ouverture, moins les trades de l'équipe vus par OM
  let volume = s.volumeUsd;
  if (!isArc) {
    const total = Number(t.volume_total_usd) || 0;
    // Volume de départ pas encore relevé : on ne compte que ce qu'OM a vu
    const since = t.hackathon_baseline_volume == null ? 0 : Math.max(0, total - Number(t.hackathon_baseline_volume));
    const teamVol = trades.filter((x) => team.has(x.wallet) && x.tsMs >= win.startMs && x.tsMs <= win.endMs).reduce((n, x) => n + x.usd, 0);
    volume = Math.max(s.volumeUsd, since - teamVol);
  }
  const rate = isArc ? PLATFORM_RATE.arc : t.sol_fee_tier === "low" ? PLATFORM_RATE.solanaLow : PLATFORM_RATE.solanaStandard;

  const row: Record<string, unknown> = {
    project_id: p.id, votes: s.votes, volume_usd: volume, platform_rate: rate,
    had_volume_7d: s.recent7d || (Number(t.volume_24h_usd) || 0) > 0, updated_at: new Date().toISOString(),
  };

  if (withHolders && t.mint_address) {
    if (isArc) {
      const bal = await arcBalances(db, t.mint_address);
      if (bal) {
        const total = bal.reduce((n, b) => n + b.raw, 0n);
        const real = bal.filter((b) => !team.has(b.owner)).map((b) => ({ ...b, pct: total > 0n ? Number((b.raw * 10_000_000n) / total) / 100_000 : 0 }))
          .filter((b) => b.pct >= RULES.minHolderPct).sort((a, b) => b.pct - a.pct);
        row.holders = real.length;
        row.top10_pct = real.slice(0, 10).reduce((n, b) => n + b.pct, 0);
        row.biggest_pct = real[0]?.pct ?? 0;
        row.bundle_pct = 0;
        row.holders_updated_at = new Date().toISOString();
      }
    } else {
      const hj = await fetch(`${origin}/api/launchpad/holders/${t.mint_address}`, { signal: AbortSignal.timeout(25000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (hj?.holders) {
        const real = (hj.holders as { owner: string; pct: number; isProgram: boolean }[]).filter((h) => !h.isProgram && !team.has(h.owner) && h.pct >= RULES.minHolderPct);
        const programs = (hj.holders as { isProgram: boolean }[]).filter((h) => h.isProgram).length;
        const teamInTop = (hj.holders as { owner: string }[]).filter((h) => team.has(h.owner)).length;
        row.holders = Math.max(0, Number(hj.total ?? real.length) - programs - teamInTop);
        row.top10_pct = real.slice(0, 10).reduce((n, h) => n + h.pct, 0);
        row.biggest_pct = real[0]?.pct ?? 0;
        const bj = await fetch(`${origin}/api/launchpad/bundle/${t.mint_address}`, { signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        row.bundle_pct = Number(bj?.pct ?? 0);
        row.holders_updated_at = new Date().toISOString();
      }
    }
  }
  const { error } = await db.from("hackathon_stats").upsert(row, { onConflict: "project_id" });
  if (error) console.error("[hackathon-stats] upsert:", error.message);
  // Diplômé et sain, avec des holders relus à l'instant : la récompense est fixée (une seule fois)
  if (!error && row.holders_updated_at) await lockReward(db, p, t.status === "graduated", s.votesByWallet);
  return !error;
}

/** Un seul token, sans les holders : appelé juste après un achat ou une vente. */
export async function refreshToken(db: Db, tokenId: string): Promise<void> {
  if (hackathonPhase() !== "live") return;
  const { data: p } = await db.from("hackathon_projects").select(PROJECT).eq("token_id", tokenId).eq("status", "approved").maybeSingle();
  if (!p) return;
  const { data: t } = await db.from("launchpad_tokens").select(TOKEN).eq("id", tokenId).maybeSingle();
  if (t) await refreshProject(db, p as Project, t as Tok, false);
}

let running: Promise<{ projects: number; updated: number }> | null = null;
let lastRun = 0;

/** Tous les projets. Un seul calcul à la fois par processus. */
export function refreshAll(db: Db): Promise<{ projects: number; updated: number }> {
  running ??= run(db).finally(() => { running = null; lastRun = Date.now(); });
  return running;
}

/** Relance le calcul en arrière-plan si le dernier est trop vieux (le cron peut être absent ou en panne). */
export function refreshIfStale(db: Db): void {
  if (running || hackathonPhase() !== "live" || Date.now() - lastRun < STALE_MS) return;
  void refreshAll(db).catch((e) => console.error("[hackathon-stats]", e));
}

async function run(db: Db): Promise<{ projects: number; updated: number }> {
  // Volume de départ : une seule fois, pour les tokens déjà lancés à l'ouverture
  await db.from("launchpad_tokens").update({ hackathon_baseline_volume: 0 }).is("hackathon_baseline_volume", null).gte("created_at", HACKATHON.countsFrom);
  const { data: pre } = await db.from("launchpad_tokens").select("id, volume_total_usd").is("hackathon_baseline_volume", null);
  for (const t of (pre ?? []) as { id: string; volume_total_usd: number | null }[]) {
    await db.from("launchpad_tokens").update({ hackathon_baseline_volume: Number(t.volume_total_usd) || 0 }).eq("id", t.id).is("hackathon_baseline_volume", null);
  }

  const { data: projects } = await db.from("hackathon_projects").select(PROJECT).eq("status", "approved");
  const list = (projects ?? []) as Project[];
  if (list.length === 0) return { projects: 0, updated: 0 };
  const { data: toks } = await db.from("launchpad_tokens").select(TOKEN).in("id", list.map((p) => p.token_id));
  const tokOf = new Map<string, Tok>(((toks ?? []) as Tok[]).map((t) => [t.id, t]));

  // Holders : par petits lots, les plus anciens d'abord
  const { data: old } = await db.from("hackathon_stats").select("project_id, holders_updated_at").in("project_id", list.map((p) => p.id));
  const holdersAt = new Map<string, number>(((old ?? []) as { project_id: string; holders_updated_at: string | null }[]).map((r) => [r.project_id, r.holders_updated_at ? Date.parse(r.holders_updated_at) : 0]));
  const withHolders = new Set([...list].sort((a, b) => (holdersAt.get(a.id) ?? 0) - (holdersAt.get(b.id) ?? 0)).slice(0, HOLDER_BATCH).map((p) => p.id));

  let updated = 0;
  for (const p of list) {
    const t = tokOf.get(p.token_id);
    if (!t) continue;
    try { if (await refreshProject(db, p, t, withHolders.has(p.id))) updated++; } catch (e) { console.error("[hackathon-stats] project", p.id, e); }
  }
  return { projects: list.length, updated };
}
