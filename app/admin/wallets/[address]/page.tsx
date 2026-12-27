import { thumb } from "@/lib/thumb";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, Bot, ExternalLink, Lock, Megaphone, ShieldCheck } from "lucide-react";
import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import { getUserDetail } from "@/lib/admin-user-detail";
import { EARNING_LEVELS } from "@/lib/earning-levels";
import { resolveProfileParam } from "@/lib/handles";

export const metadata: Metadata = { title: "User · Admin" };
export const revalidate = 0;

const n = (v: number | null | undefined, d = 0) => (v == null ? "-" : v.toLocaleString("en-US", { maximumFractionDigits: d }));
const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "-");
const short = (w: string) => `${w.slice(0, 6)}…${w.slice(-4)}`;

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="num mt-1 text-xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4">{children}</div>
    </section>
  );
}

/** Dernières lignes d'une activité (rien n'est affiché s'il n'y en a pas) */
function Recent({ title, rows }: { title: string; rows: { id: string; a: string; b: string; at: unknown; href?: string }[] }) {
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {rows.map((r) => (
        <div key={r.id} className="flex items-baseline justify-between gap-3 border-t border-border py-2.5 text-sm first:border-0">
          <span className="min-w-0">{r.href ? <Link href={r.href} className="font-semibold hover:underline">{r.a}</Link> : <span className="font-semibold">{r.a}</span>}<span className="block truncate text-xs text-muted-foreground">{r.b}</span></span>
          <span className="shrink-0 text-xs text-muted-foreground">{date(r.at)}</span>
        </div>
      ))}
    </section>
  );
}

/** Admin : tout sur un utilisateur (sauf le contenu de ses messages, groupes et chaînes, qui reste privé) */
export default async function AdminUserPage({ params }: { params: Promise<{ address: string }> }) {
  await guardAdminPage();
  const address = await resolveProfileParam((await params).address);
  if (!address) notFound();
  const d = await getUserDetail(address);
  if (!d) notFound();
  const w = d.wallet as Record<string, string | number | boolean | null>;
  const username = (w.username as string | null) ?? null;
  const c = d.counts;

  return (
    <div className="space-y-6">
      <Link href="/admin/wallets" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />All users</Link>

      {/* En-tête : photo, nom, identifiant, adresse, statuts */}
      <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-border bg-card p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb((w.avatar_src as string) || "/omdot-icon.png", 64)} alt="" className="size-16 rounded-full bg-muted object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-bold">{(w.display_name as string) || username || short(address)}</p>
          <p className="text-sm text-muted-foreground">{username ? `@${username}` : "No username"}</p>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{address}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            {w.role === "admin" && <span className="rounded-full bg-orange-500/15 px-2.5 py-1 text-orange-500">Admin</span>}
            {d.omero >= 1000 && <span className="flex items-center gap-1 rounded-full bg-[#34a4f1]/15 px-2.5 py-1 text-[#34a4f1]"><ShieldCheck className="size-3.5" />Verified</span>}
            {d.ambassador?.active && <span className="flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-background"><Megaphone className="size-3.5" />Ambassador</span>}
            {w.ai_owner && <span className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1"><Bot className="size-3.5" />AI wallet of {short(String(w.ai_owner))}</span>}
            {d.banned && <span className="flex items-center gap-1 rounded-full bg-down/15 px-2.5 py-1 text-down"><Ban className="size-3.5" />Banned{d.banned.reason ? `: ${d.banned.reason}` : ""}</span>}
            <span className="rounded-full bg-muted px-2.5 py-1">{String(w.status ?? "active")}</span>
          </div>
        </div>
        <Link href={username ? `/@${username}` : `/profile/${address}`} className="flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted">Public profile<ExternalLink className="size-4" /></Link>
      </div>

      <Section title="Account">
        <Stat label="First connection" value={date(w.first_connected_at)} />
        <Stat label="Last connection" value={date(w.last_connected_at)} />
        <Stat label="Connections" value={n(Number(w.connection_count ?? 0))} />
        <Stat label="Last activity" value={date(w.latest_activity_at)} sub={(w.latest_activity_label as string) || undefined} />
        <Stat label="X account" value={d.xLink?.x_username ? `@${d.xLink.x_username}` : w.twitter_handle ? `@${String(w.twitter_handle).replace(/^@/, "")}` : "-"} sub={d.xLink ? "Signed in with X" : undefined} />
        <Stat label="GitHub" value={w.github_handle ? String(w.github_handle) : "-"} />
        <Stat label="Referred by" value={d.referrer ? short(d.referrer) : "-"} />
        <Stat label="People referred" value={n(c.referred)} />
      </Section>

      <Section title="Social">
        <Stat label="Posts" value={n(c.posts)} sub={c.hiddenPosts ? `${n(c.hiddenPosts)} hidden by moderation` : undefined} />
        <Stat label="Replies" value={n(c.replies)} />
        <Stat label="Likes given" value={n(c.likes)} />
        <Stat label="Bookmarks" value={n(c.bookmarks)} />
        <Stat label="Followers" value={n(c.followers)} />
        <Stat label="Following" value={n(c.following)} />
        <Stat label="Communities" value={n(c.communities)} />
        <Stat label="Groups and channels" value={n(c.chats)} sub="Membership only" />
      </Section>

      <Section title="Money and rewards">
        <Stat label="Omero balance" value={n(d.omero)} />
        <Stat label="Swaps" value={n(c.swaps)} sub={c.swapVolume != null ? `$${n(c.swapVolume, 2)} volume` : undefined} />
        <Stat label="Pool predictions" value={n(c.poolBets)} sub={c.poolStaked != null ? `${n(c.poolStaked, 2)} staked` : undefined} />
        <Stat label="Tokens launched" value={n(c.tokens)} />
        <Stat label="Paid (USDC)" value={n(Number(w.total_paid_usdc ?? 0), 2)} sub={`${n(Number(w.payment_count ?? 0))} payments`} />
        <Stat label="Won (USDC)" value={n(Number(w.total_won_usdc ?? 0), 2)} />
        <Stat label="Omero tips" value={`${n(c.tipsSent)} sent`} sub={`${n(c.tipsReceived)} received`} />
        <Stat label="$WARREN tips" value={`${n(c.warrenSent, 2)} sent`} sub={`${n(c.warrenReceived, 2)} received`} />
      </Section>

      <Section title="Level">
        <Stat label="Level" value={d.level && d.level.level >= 0 ? EARNING_LEVELS[d.level.level].name : "None yet"} />
        <Stat label="Earned on OM" value={d.level ? `$${n(Number(d.level.earned_usd), 2)}` : "-"} />
        <Stat label="Tokens and markets" value={d.level ? `$${n(Number(d.level.tokens_usd) + Number(d.level.markets_usd), 2)}` : "-"} />
        <Stat label="Referrals" value={d.level ? `$${n(Number(d.level.referral_usd), 2)}` : "-"} />
      </Section>

      <Recent title="Level bonuses" rows={d.bonuses.map((r) => ({ id: String(r.id), a: `${n(Number(r.amount_usd), 2)} ${String(r.coin).toUpperCase()}`, b: String(r.status), at: r.created_at }))} />
      <Recent title="Tokens launched" rows={d.lastTokens.map((r) => ({ id: String(r.id), a: `${String(r.name)} ($${String(r.ticker)})`, b: `${String(r.chain ?? "solana")} · ${String(r.status)}`, at: r.created_at, href: `/launchpad/${String(r.id)}` }))} />
      <Recent title="Latest swaps" rows={d.lastSwaps.map((r) => ({ id: String(r.id), a: `${r.side === "sell" ? "Sell" : "Buy"} · $${n(Number(r.volume_usd ?? 0), 2)}`, b: `${String(r.chain)} · ${short(String(r.traded_mint ?? ""))}`, at: r.created_at }))} />
      <Recent title="Latest predictions" rows={d.lastBets.map((r) => ({ id: String(r.id), a: `${n(Number(r.amount), 2)} ${String(r.token).toUpperCase()}`, b: `${String(r.status)}${r.payout_amount != null ? ` · paid out ${n(Number(r.payout_amount), 2)}` : ""}`, at: r.created_at }))} />
      <Recent title="Withdrawals" rows={d.withdrawals.map((r) => ({ id: String(r.id), a: `${n(Number(r.amount), 2)} ${String(r.token).toUpperCase()}`, b: String(r.status), at: r.created_at }))} />

      <Section title="Moderation">
        <Stat label="Reports on their posts" value={n(c.reportsAgainst)} />
        <Stat label="Reports they made" value={n(c.reportsMade)} />
        <Stat label="Ambassador" value={d.ambassador?.active ? "Yes" : d.ambassador ? "Removed" : "No"} sub={d.ambassador?.approved_at ? `since ${date(d.ambassador.approved_at)}` : undefined} />
        <Stat label="AI wallets (Janus)" value={n(d.aiWallets.length)} sub={d.aiWallets.map((a) => short(a.sol_address)).join(", ") || undefined} />
      </Section>

      {/* Tous les champs du compte, tels qu'enregistrés */}
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">All account fields</h2>
        <div className="overflow-hidden rounded-2xl border border-border">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {Object.entries(w).filter(([, v]) => v !== null && v !== "").map(([k, v]) => (
                <tr key={k}><td className="w-1/3 bg-muted/30 px-4 py-2 font-mono text-xs text-muted-foreground">{k}</td><td className="break-all px-4 py-2 text-xs">{typeof v === "object" ? JSON.stringify(v) : String(v)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="flex items-start gap-2 rounded-2xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
        <Lock className="mt-0.5 size-4 shrink-0" />
        Private messages, groups and channels stay private: the admin area never shows what people write to each other, only how many groups and channels they belong to.
      </p>
    </div>
  );
}
