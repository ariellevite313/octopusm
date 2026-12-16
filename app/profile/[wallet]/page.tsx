import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import { Megaphone } from "lucide-react";
import { notFound } from "next/navigation";
import { getPublicProfile } from "@/services/profile-service";
import { HANDLE_RE, resolveProfileParam } from "@/lib/handles";
import { ProfileWorth } from "@/components/profile/profile-worth";
import { MessageButton, type ProfileStats } from "@/components/profile/profile-actions";
import type { PinnedPost } from "@/components/profile/profile-pinned";
import { ProfileTabs } from "@/components/profile/profile-tabs";
import { OctoBadge } from "@/components/leaderboard/octo-tier-badge";
import { fmt, shortAddress } from "@/lib/format";
import { Tr } from "@/lib/i18n";
import { MemberSince } from "@/components/profile/member-since";
import { FollowButton, FollowCounts, BannerCamera, ProfileMenu, EditProfileButton } from "@/components/profile/profile-social";
import { ProfileTopBar } from "@/components/profile/profile-top-bar";
import { WarrenCardButton, WarrenTipButton } from "@/components/warren/warren";
import { createAdminClient } from "@/lib/supabase/server";
import { getFeaturedTokens } from "@/lib/social/featured-token";
import { FeaturedTokenControl } from "@/components/profile/featured-token";
import { AvatarZoom } from "@/components/profile/avatar-zoom";
import { AidoBadge } from "@/components/profile/aido-link";
import { ProfileBio, ProfileCommunity, type PinnedCommunity } from "@/components/profile/profile-community";
import { memberFaces } from "@/lib/social/communities";
import Link from "next/link";
import { JanusBadgeIcon } from "@/components/janus/janus-icon";
import { FrameWrap } from "@/components/profile/profile-flair";
import { ProfileAnim } from "@/components/profile/profile-anim";
import { TradeBorderWrap } from "@/components/profile/trade-border";
import { borderOf } from "@/lib/trade-borders";
import { animOf, type AnimId } from "@/lib/profile-anims";
import { LevelsButton } from "@/components/profile/levels-sheet";
import { frameOf, levelIndex, type FrameId } from "@/lib/profile-cosmetics";
import { OCTO_TIERS } from "@/components/leaderboard/octo-tier-badge";

// ─── Page config ──────────────────────────────────────────────────────────────

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ wallet: string }>;
}): Promise<Metadata> {
  const { wallet: raw } = await params;
  const p = decodeURIComponent(raw).replace(/^@/, "");
  const short = HANDLE_RE.test(p) ? `@${p}` : `${p.slice(0, 4)}…${p.slice(-4)}`;
  return {
    title: `Profile · ${short}`,
    description: `Public profile of ${short} on OMdotfun`,
  };
}

// X (Twitter) logo SVG
function XLogo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-label="X (Twitter)">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.259 5.63L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  );
}

// ─── Skeleton ────────────────────────────────────────────────────────────────

function ProfileSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Identity card skeleton */}
      <div className="rounded-[22px] border border-border bg-card p-5">
        <div className="flex items-start gap-4">
          <div className="size-14 shrink-0 rounded-full bg-muted/50" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 rounded bg-muted/50" />
            <div className="h-3 w-20 rounded bg-muted/40" />
            <div className="h-3 w-24 rounded bg-muted/30" />
          </div>
          <div className="h-8 w-12 rounded bg-muted/40" />
        </div>
        <div className="mt-4 grid grid-cols-3 divide-x divide-border border-t border-border pt-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="px-2 text-center space-y-1">
              <div className="mx-auto h-2.5 w-12 rounded bg-muted/40" />
              <div className="mx-auto h-5 w-10 rounded bg-muted/50" />
            </div>
          ))}
        </div>
      </div>
      {/* Chart skeleton */}
      <div className="rounded-[22px] border border-border bg-card p-4">
        <div className="flex gap-2 mb-4">
          <div className="h-7 w-20 rounded-full bg-muted/50" />
          <div className="h-7 w-24 rounded-full bg-muted/40" />
        </div>
        <div className="h-3 w-24 rounded bg-muted/40 mb-2" />
        <div className="h-6 w-28 rounded bg-muted/50 mb-4" />
        <div className="h-32 rounded bg-muted/20" />
      </div>
      {/* Activity skeleton */}
      <div className="rounded-[22px] border border-border bg-card overflow-hidden">
        <div className="border-b border-border px-4 py-2.5">
          <div className="h-2.5 w-28 rounded bg-muted/40" />
        </div>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3 border-b border-border last:border-0">
            <div className="h-5 w-14 rounded-full bg-muted/40" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-40 rounded bg-muted/50" />
              <div className="h-2.5 w-24 rounded bg-muted/30" />
            </div>
            <div className="h-4 w-16 rounded bg-muted/40" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Squad du hackathon choisie par le wallet : nom et logo du token du projet. */
async function profileSquad(wallet: string): Promise<{ id: string; name: string; logo: string | null; href: string } | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createAdminClient() as any;
    // Squad autour d'un token (si la migration 20270112 est passée), sinon celle du hackathon
    const tk = await db.from("wallets").select("profile_token_squad").eq("address", wallet).maybeSingle();
    if (!tk.error && tk.data?.profile_token_squad) {
      const { data: q } = await db.from("squads").select("id, name, logo_url, hidden").eq("id", tk.data.profile_token_squad).maybeSingle();
      if (q && !q.hidden) return { id: q.id, name: q.name, logo: q.logo_url ?? null, href: `/squads/${q.id}` };
    }
    const { data: w, error } = await db.from("wallets").select("profile_squad").eq("address", wallet).maybeSingle();
    if (error || !w?.profile_squad) return null;
    const { data: p } = await db.from("hackathon_projects").select("id, name, status, token_id").eq("id", w.profile_squad).maybeSingle();
    if (!p || p.status !== "approved") return null;
    const { data: t } = await db.from("launchpad_tokens").select("logo_url").eq("id", p.token_id).maybeSingle();
    return { id: p.id, name: p.name, logo: t?.logo_url ?? null, href: `/hackathon/squad/${p.id}` };
  } catch { return null; }
}

/** Avatar du profil : animation débloquée avec le solde Omero (et couronne royale), sinon l'ancien contour. */
function AvatarDeco({ anim, royal, frame, crown, border, children }: { anim: AnimId | null; royal: boolean; frame: FrameId | null; crown: boolean; border: string | null; children: React.ReactNode }) {
  if (border) return <TradeBorderWrap id={border} size={96}>{children}</TradeBorderWrap>;
  if (anim || royal) return <ProfileAnim anim={anim} crown={royal} size={96}>{children}</ProfileAnim>;
  return <FrameWrap frame={frame} crown={crown}>{children}</FrameWrap>;
}

// ─── Profile content (async, data-fetching) ───────────────────────────────────

async function ProfileContent({ wallet }: { wallet: string }) {
  const data = await getPublicProfile(wallet);

  const displayName = data.wallet?.display_name ?? shortAddress(wallet);
  const profileStats: ProfileStats = {
                rounds: data.stats.total_rounds, winRate: data.stats.win_rate, omero: data.stats.octo_balance, rank: data.stats.rank ?? null,
                earnedUsd: data.earnings.won_usd + data.earnings.launchpad_usd + data.earnings.market_fees_usd,
                predictionUsd: data.earnings.won_usd, launchpadUsd: data.earnings.launchpad_usd, marketFeesUsd: data.earnings.market_fees_usd,
                openCount: data.earnings.open_count, openStakeUsd: data.earnings.open_stake_usd,
  };
  const avatarSrc   = data.wallet?.avatar_src ?? null;
  const joinedAt    = data.wallet?.created_at ?? null;

  // Bannière lue hors cache (le profil public est mis en cache 60 s)
  let bannerSrc: string | null = null;
  let frame: FrameId | null = null;
  let anim: AnimId | null = null;
  let border: string | null = null;
  let github: string | null = null;
  let royal = false;
  let aiOwner: { wallet: string; name: string } | null = null;
  let aido: string | null = null;
  let aidoHandle: string | null = null;
  let postCount = 0;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any;
    const { data: b } = await admin.from("wallets").select("banner_src, ai_owner").eq("address", wallet).maybeSingle();
    bannerSrc = b?.banner_src ?? null;
    const { count: pc } = await admin.from("posts").select("id", { count: "exact", head: true }).eq("author", wallet);
    postCount = pc ?? 0;
    // Animations de profil (colonnes ajoutées par 20261221_profile_cosmetics)
    const { data: fx } = await admin.from("wallets").select("profile_frame").eq("address", wallet).maybeSingle();
    if (fx) {
      const f = frameOf(fx.profile_frame);
      // Un contour de niveau n'est plus porté si le niveau est redescendu
      const lvlOk = !f || !("level" in f.unlock) || levelIndex(data.stats.octo_balance) >= OCTO_TIERS.findIndex((t) => t.label === (f.unlock as { level: string }).level);
      frame = f && lvlOk ? f.id : null;
    }
    // Animation d'avatar et couronne royale (colonnes ajoutées par 20261228_profile_anims)
    const { data: ax } = await admin.from("wallets").select("profile_anim, profile_crown").eq("address", wallet).maybeSingle();
    anim = animOf(ax?.profile_anim)?.id ?? null;
    // Bordure gagnée en tradant sur OM (colonne de 20270108_trade_borders ; absente avant : sans bordure)
    border = await admin.from("wallets").select("profile_border").eq("address", wallet).maybeSingle().then((r: { data: { profile_border?: string | null } | null }) => borderOf(r.data?.profile_border)?.id ?? null, () => null);
    // GitHub (colonne ajoutée par 20270101_github_handle)
    const { data: gx } = await admin.from("wallets").select("github_handle").eq("address", wallet).maybeSingle();
    github = gx?.github_handle ?? null;
    royal = ax?.profile_crown === true;
    if (b?.ai_owner) {
      const { data: o } = await admin.from("wallets").select("display_name, username").eq("address", b.ai_owner).maybeSingle();
      aiOwner = { wallet: b.ai_owner, name: o?.display_name || o?.username || shortAddress(b.ai_owner) };
    }
    const { data: l } = await admin.from("aido_links").select("aido_address, aido_handle").eq("wallet", wallet).maybeSingle();
    aido = l?.aido_address ?? null;
    aidoHandle = l?.aido_handle ?? null;
  } catch { /* colonnes absentes avant migration */ }
  // L'ancienne couronne du top 5 est retirée : la couronne royale (animation) la remplace
  const crown = false;
  const featured = (await getFeaturedTokens(createAdminClient(), [wallet])).get(wallet) ?? null;
  // Squad du hackathon affichée à côté du nom (colonne de 20270109_squads ; absente avant : rien)
  const squad = await profileSquad(wallet);
  // Bio et communauté épinglée (colonnes ajoutées par la migration des communautés)
  let bio: string | null = null;
  let ambassador = false;
  let ambInfo: { since: string | null; referred: number; community: { slug: string; name: string; members: number } | null } | null = null;
  let pinned: PinnedCommunity | null = null;
  let pinnedPost: PinnedPost | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = createAdminClient() as any;
    const { data: w } = await admin.from("wallets").select("bio, pinned_community_id").eq("address", wallet).maybeSingle();
    bio = w?.bio ?? null;
    // Post épinglé (colonne de la migration 20261227)
    const { data: pw, error: pwErr } = await admin.from("wallets").select("pinned_post_id").eq("address", wallet).maybeSingle();
    if (!pwErr && pw?.pinned_post_id) {
      const { data: pp } = await admin.from("posts").select("id, body, created_at, images, hidden").eq("id", pw.pinned_post_id).maybeSingle();
      if (pp && !pp.hidden) pinnedPost = { id: pp.id, text: String(pp.body ?? ""), at: pp.created_at, image: Array.isArray(pp.images) ? pp.images[0] ?? null : null };
    }
    const { data: amb } = await admin.from("ambassadors").select("active, approved_at, community_id").eq("wallet", wallet).maybeSingle();
    ambassador = !!amb?.active;
    if (ambassador) {
      const [{ count }, comm] = await Promise.all([
        admin.from("referrals").select("referred_wallet", { count: "exact", head: true }).eq("referrer_wallet", wallet),
        amb.community_id ? admin.from("communities").select("slug, name, member_count").eq("id", amb.community_id).eq("hidden", false).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      ambInfo = { since: amb.approved_at ?? null, referred: Number(count) || 0, community: comm.data ? { slug: comm.data.slug, name: comm.data.name, members: Number(comm.data.member_count) || 0 } : null };
    }
    if (w?.pinned_community_id) {
      const { data: c } = await admin.from("communities").select("id, slug, name, logo_src, category, member_count").eq("id", w.pinned_community_id).eq("hidden", false).maybeSingle();
      if (c) pinned = { slug: c.slug, name: c.name, logo_src: c.logo_src, category: c.category, member_count: c.member_count, faces: await memberFaces(admin, c.id, 4) };
    }
  } catch { /* avant migration */ }


  return (
    <>
      {/* ── 1. Identity card ─────────────────────────────────────────── */}
      <div className="-mx-4 overflow-hidden border-b border-border bg-card sm:mx-0 sm:rounded-[24px] sm:border">
        {/* Banner */}
        <div
          className="profile-banner relative h-[calc(11rem+env(safe-area-inset-top))] bg-cover bg-center sm:h-56"
          style={bannerSrc ? { backgroundImage: `url(${bannerSrc})` } : undefined}
        >
          <ProfileTopBar name={displayName} posts={postCount} banner={bannerSrc} />
          <ProfileMenu wallet={wallet} username={data.wallet?.username ?? null} hasFeatured={!!featured} name={displayName} hasBanner={!!bannerSrc} />
          <BannerCamera wallet={wallet} />
        </div>

        {/* Le contenu remonte sur la bannière en courbe */}
        <div className="relative -mt-7 flow-root rounded-t-[28px] bg-card px-5 pb-5">
          {/* Avatar, large, overlapping the banner */}
          <div className="relative z-10 -mt-[48px] mb-3 flex items-end justify-between">
            <AvatarDeco anim={anim} royal={royal} frame={frame} crown={crown} border={border}>
            {avatarSrc ? (
              <AvatarZoom src={avatarSrc} alt={displayName}>
                <Image
                  src={avatarSrc}
                  alt={displayName}
                  width={96}
                  height={96}
                  className={`size-[96px] shrink-0 rounded-full object-cover ring-1 ring-card ${data.stats.rank && data.stats.rank <= 3 ? "avatar-glow" : ""}`}
                />
              </AvatarZoom>
            ) : (
              <div className={`flex size-[96px] shrink-0 items-center justify-center rounded-full bg-primary text-4xl font-bold text-white ring-1 ring-card ${data.stats.rank && data.stats.rank <= 3 ? "avatar-glow" : ""}`}>
                {displayName[0].toUpperCase()}
              </div>
            )}
            </AvatarDeco>
            <div className="flex items-center gap-2 pb-1">
              {data.wallet?.twitter_handle && (
                <a
                  href={`https://twitter.com/${data.wallet.twitter_handle}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`@${data.wallet.twitter_handle}`}
                  title={`@${data.wallet.twitter_handle}`}
                  className="flex size-10 items-center justify-center text-foreground transition-opacity hover:opacity-70"
                >
                  <XLogo size={18} />
                </a>
              )}
              {github && (
                <a href={`https://github.com/${github}`} target="_blank" rel="noopener noreferrer" aria-label={`GitHub ${github}`} title={`github.com/${github}`}
                  className="flex size-10 items-center justify-center text-foreground transition-opacity hover:opacity-70">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" /></svg>
                </a>
              )}
              <WarrenCardButton wallet={wallet} size="lg" />
            </div>
          </div>

          {/* Name + badge */}
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-[30px] font-extrabold leading-tight tracking-tight text-foreground">
              {displayName}
            </h1>
            <OctoBadge totalOcto={data.stats.octo_balance} size={24} />
            <FeaturedTokenControl wallet={wallet} token={featured} />
          </div>
          {squad && (
            <Link href={squad.href} className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-full bg-muted py-1 pl-1 pr-3">
              {squad.logo ? <img src={squad.logo} alt="" className="size-6 rounded-full object-cover" /> : <span className="size-6 rounded-full bg-foreground/20" />}
              <span className="font-squad truncate text-[12px]">{squad.name.toUpperCase()}</span>
              <span className="font-squad shrink-0 rounded bg-foreground px-1 text-[9px] text-background">SQUAD</span>
            </Link>
          )}

          {/* Handle + X */}
          <p className="mt-1.5 text-[15px] text-muted-foreground">{data.wallet?.username ? `@${data.wallet.username}` : <span className="font-mono">{shortAddress(wallet)}</span>}</p>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <LevelsButton wallet={wallet} avatar={avatarSrc} stats={profileStats} />
            {aiOwner && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground py-1 pl-1 pr-3 text-[12px] font-bold text-background">
                <JanusBadgeIcon size={18} />Janus <span className="font-medium opacity-80"><Tr>AI of</Tr></span> <Link href={`/profile/${aiOwner.wallet}`} className="underline">{aiOwner.name}</Link>
              </span>
            )}
            {ambassador && <Link href="/ambassadors" className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 text-[12px] font-bold text-background"><Megaphone className="size-3.5" /><Tr>Ambassador</Tr></Link>}
            {!aiOwner && <AidoBadge wallet={wallet} aido={aido} handle={aidoHandle} />}
          </div>

          {ambassador && ambInfo && (
            <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border bg-border">
              <div className="bg-card px-3 py-2.5"><p className="num text-[18px] font-extrabold text-foreground">{ambInfo.referred.toLocaleString()}</p><p className="text-[11px] text-muted-foreground"><Tr>People referred</Tr></p></div>
              <div className="bg-card px-3 py-2.5"><p className="num text-[18px] font-extrabold text-foreground">{ambInfo.since ? new Date(ambInfo.since).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "-"}</p><p className="text-[11px] text-muted-foreground"><Tr>Ambassador since</Tr></p></div>
              {ambInfo.community
                ? <Link href={`/c/${ambInfo.community.slug}`} className="min-w-0 bg-card px-3 py-2.5 transition-colors hover:bg-muted/50"><p className="truncate text-[15px] font-extrabold text-foreground">{ambInfo.community.name}</p><p className="num text-[11px] text-muted-foreground">{ambInfo.community.members.toLocaleString()} <Tr>members</Tr></p></Link>
                : <div className="bg-card px-3 py-2.5"><p className="text-[15px] font-extrabold text-foreground">-</p><p className="text-[11px] text-muted-foreground"><Tr>Community</Tr></p></div>}
            </div>
          )}

          <ProfileBio wallet={wallet} bio={bio} />

          {/* Stats, inline, like followers / following */}
          <div className="num mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[15px]">
            <span><span className="font-bold text-foreground">{data.stats.total_rounds}</span> <span className="text-muted-foreground"><Tr>Rounds</Tr></span></span>
            <span><span className="font-bold text-up">{data.stats.win_rate}%</span> <span className="text-muted-foreground"><Tr>Win rate</Tr></span></span>
            <span><span className="font-bold text-foreground">{fmt(data.stats.octo_balance, 0)}</span> <span className="text-muted-foreground">OMERO</span></span>
            {data.stats.rank && (
              <span><span className="font-bold text-foreground">#{data.stats.rank}</span> <span className="text-muted-foreground"><Tr>Rank</Tr></span></span>
            )}
            <FollowCounts wallet={wallet} />
          </div>

          {/* Message + Follow */}
          <div className="mt-4 flex gap-2 [&>button]:flex-1">
            <MessageButton wallet={wallet} />
            <FollowButton wallet={wallet} />
            <EditProfileButton wallet={wallet} banner={bannerSrc} />
            <WarrenTipButton to={wallet} name={displayName} variant="pill" className="!flex-none" />
          </div>



          {joinedAt && (
            <p className="mt-2 text-[13px] text-muted-foreground">
              <MemberSince iso={joinedAt} />
            </p>
          )}
          <ProfileCommunity c={pinned} />
        </div>
      </div>

      {/* ── Ce qu'il y a dans le portefeuille, en dollars (à la place du total gagné) ── */}
      <ProfileWorth wallet={wallet} />

      {/* ── Recent activity / Tokens launched / Markets created (tabs) ── */}
      <ProfileTabs
        activity={data.activity}
        volume={data.volume}
        tokens={data.created_tokens}
        markets={data.created_markets}
        wallet={wallet}
        pinnedId={pinnedPost?.id ?? null}
      />

      {/* Empty state */}
      {false && data.stats.total_rounds === 0 && data.created_markets.length === 0 && data.created_tokens.length === 0 && (
        <div className="rounded-[22px] border border-border bg-card px-6 py-16 text-center">
          <p className="text-muted-foreground"><Tr>No activity yet for this address.</Tr></p>
        </div>
      )}
    </>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ wallet: string }>;
}) {
  const { wallet: rawWallet } = await params;

  // Adresse Solana (base58), Arc / EVM (0x…, en minuscules), ou identifiant @ (lien partagé : omdot.fun/@nom)
  const wallet = await resolveProfileParam(rawWallet);
  if (!wallet) notFound();

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl space-y-6 px-4 pb-6 sm:pt-6">
        <Suspense fallback={<ProfileSkeleton />}>
          <ProfileContent wallet={wallet} />
        </Suspense>
      </div>
    </div>
  );
}
