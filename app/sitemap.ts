import type { MetadataRoute } from "next";
import { createAdminClient } from "@/lib/supabase/server";
import { isRemovedToken } from "@/lib/removed-tokens";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://omdot.fun";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any;

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: siteUrl,                                  lastModified: new Date(), changeFrequency: "hourly",  priority: 1.0 },
    { url: `${siteUrl}/launchpad`,                   lastModified: new Date(), changeFrequency: "hourly",  priority: 0.9 },
    { url: `${siteUrl}/pools`,                       lastModified: new Date(), changeFrequency: "hourly",  priority: 0.9 },
    { url: `${siteUrl}/crypto`,                      lastModified: new Date(), changeFrequency: "hourly",  priority: 0.8 },
    { url: `${siteUrl}/leaderboard`,                 lastModified: new Date(), changeFrequency: "hourly",  priority: 0.7 },
    { url: `${siteUrl}/leaderboard/predictions`,     lastModified: new Date(), changeFrequency: "hourly",  priority: 0.7 },
    { url: `${siteUrl}/leaderboard/launchpad`,       lastModified: new Date(), changeFrequency: "hourly",  priority: 0.7 },
    { url: `${siteUrl}/archive`,                     lastModified: new Date(), changeFrequency: "daily",   priority: 0.6 },
    { url: `${siteUrl}/hackathon`,                   lastModified: new Date(), changeFrequency: "daily",   priority: 0.9 },
    { url: `${siteUrl}/ambassadors`,                 lastModified: new Date(), changeFrequency: "weekly",  priority: 0.7 },
    { url: `${siteUrl}/prediction`,                  lastModified: new Date(), changeFrequency: "hourly",  priority: 0.9 },
    { url: `${siteUrl}/terminal`,                    lastModified: new Date(), changeFrequency: "hourly",  priority: 0.8 },
    { url: `${siteUrl}/packs`,                       lastModified: new Date(), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${siteUrl}/discover`,                    lastModified: new Date(), changeFrequency: "daily",   priority: 0.6 },
    { url: `${siteUrl}/guide`,                       lastModified: new Date(), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${siteUrl}/live`,                        lastModified: new Date(), changeFrequency: "hourly",  priority: 0.7 },
    { url: `${siteUrl}/agents`,                      lastModified: new Date(), changeFrequency: "weekly",  priority: 0.5 },
    { url: `${siteUrl}/levels`,                      lastModified: new Date(), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${siteUrl}/gaming`,                      lastModified: new Date(), changeFrequency: "weekly",  priority: 0.6 },
    { url: `${siteUrl}/faq`,                         lastModified: new Date(), changeFrequency: "weekly",  priority: 0.6 },
  ];

  // Active prediction markets
  const { data: markets } = await admin
    .from("prediction_markets")
    .select("slug, id, updated_at")
    .eq("is_active", true)
    .eq("is_resolved", false)
    .limit(200);

  const marketRoutes: MetadataRoute.Sitemap = (markets ?? []).map(
    (m: { slug: string | null; id: string; updated_at: string }) => ({
      url: `${siteUrl}/prediction/${m.slug ?? m.id}`,
      lastModified: new Date(m.updated_at),
      changeFrequency: "hourly" as const,
      priority: 0.8,
    }),
  );

  // Active pools
  const { data: pools } = await admin
    .from("mutuel_markets")
    .select("slug, updated_at")
    .in("status", ["active", "closed"])
    .limit(200);

  const poolRoutes: MetadataRoute.Sitemap = (pools ?? []).map(
    (p: { slug: string; updated_at: string }) => ({
      url: `${siteUrl}/pools/${p.slug}`,
      lastModified: new Date(p.updated_at),
      changeFrequency: "hourly" as const,
      priority: 0.8,
    }),
  );

  // Active launchpad tokens, indexed by mint address (canonical URL)
  const { data: tokens } = await admin
    .from("launchpad_tokens")
    .select("mint_address, chain, updated_at")
    .in("status", ["active", "graduated"])
    .not("is_hidden", "is", true)
    .not("mint_address", "is", null)
    .limit(500);

  // Sans les tokens de test retirés du site (leur page répond 404). Un token Solana s'ouvre dans le Terminal, un token Arc sur sa page.
  const tokenRoutes: MetadataRoute.Sitemap = (tokens ?? []).filter((t: { mint_address: string }) => !isRemovedToken(t.mint_address)).map(
    (t: { mint_address: string; chain: string | null; updated_at: string }) => ({
      url: t.chain === "arc" ? `${siteUrl}/launchpad/${t.mint_address}` : `${siteUrl}/terminal?mint=${t.mint_address}`,
      lastModified: new Date(t.updated_at),
      changeFrequency: "hourly" as const,
      priority: 0.75,
    }),
  );

  // Posts récents et profils publics
  const { data: posts } = await admin
    .from("posts")
    .select("id, created_at")
    .eq("hidden", false)
    .is("repost_of", null)
    .order("created_at", { ascending: false })
    .limit(200);
  const postRoutes: MetadataRoute.Sitemap = (posts ?? []).map(
    (p: { id: string; created_at: string }) => ({
      url: `${siteUrl}/post/${p.id}`,
      lastModified: new Date(p.created_at),
      changeFrequency: "daily" as const,
      priority: 0.5,
    }),
  );
  const { data: profiles } = await admin
    .from("wallets")
    .select("address")
    .not("username", "is", null)
    .limit(200);
  const profileRoutes: MetadataRoute.Sitemap = (profiles ?? []).map(
    (w: { address: string }) => ({
      url: `${siteUrl}/profile/${w.address}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.4,
    }),
  );

  return [...staticRoutes, ...marketRoutes, ...poolRoutes, ...tokenRoutes, ...postRoutes, ...profileRoutes];
}
