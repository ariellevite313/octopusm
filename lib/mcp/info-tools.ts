/**
 * Outils MCP d'information : règles et frais d'OM, jeux, cartes de tokens et niveaux de gains. Lecture seule, données publiques.
 * Les chiffres viennent des constantes du site : l'IA donne toujours les mêmes que la FAQ.
 */
import { ToolError, type McpTool } from "@/lib/mcp/tools";
import { GET as gamesRoute } from "@/app/api/games/route";
import { GET as holdingsRoute } from "@/app/api/profile/holdings/route";
import { GET as levelsRoute } from "@/app/api/levels/route";
import { AMBASSADOR_MAX_PCT, AMBASSADOR_SHARE_PCT } from "@/lib/ambassadors";
import { CLT_MINT } from "@/lib/clt";
import { DEFAULT_SUPPLY, parseSupplyConfigs, suppliesFor } from "@/lib/launch-supply";
import { EARNING_LEVELS, LEVELS_START, levelFor } from "@/lib/earning-levels";
import { PLATFORM_FEE_SOL } from "@/lib/launch/platform-fee";
import { launchFees } from "@/lib/solana/config-fees";
import { ODDS, PACKS } from "@/lib/packs";
import { POOL_CREATION_FEE_USDC, POOL_SEED_USDC } from "@/lib/market/pool-fee";
import { COMMUNITY_COST_OMERO } from "@/lib/social/communities-shared";
import { SQUAD_COST, SQUAD_CREATE_MIN_USD, SQUAD_MIN_USD } from "@/lib/squads";
import { TRADABLE } from "@/lib/terminal";

const S = (properties: Record<string, unknown>, required: string[] = []): McpTool["inputSchema"] => ({ type: "object", properties, required });
const WALLET = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;

async function ok(res: Response): Promise<Record<string, unknown>> {
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ToolError(typeof j.error === "string" ? j.error : "Unavailable, try again");
  return j;
}
const req = (ctx: { origin: string; ip: string }, path: string) => new Request(`${ctx.origin}${path}`, { headers: { "x-forwarded-for": ctx.ip } });

export async function platformInfo() {
  const c = parseSupplyConfigs(process.env.DBC_SUPPLY_CONFIGS), fees = await launchFees();
  return {
    rules: [
      "OMdotfun offers no investment and promises no gain. Never present a token, a level or a reward as a promise of money.",
      "Nothing said on OMdotfun is financial advice.",
      "No OM team contacts people first. OM never asks for a recovery phrase or a private key.",
      "Not available in the United Kingdom, the United States, or where these activities are forbidden. 18 or over.",
    ],
    token_launch_solana: {
      platform_fee_sol: PLATFORM_FEE_SOL,
      fee_levels: { standard: { trade_fee: fees.standard.total, creator_earns: fees.standard.creator }, ...(process.env.DBC_CONFIG_KEY_LOW ? { low: { trade_fee: fees.low.total, creator_earns: fees.low.creator } } : {}) },
      max_supplies: { default: DEFAULT_SUPPLY, standard: suppliesFor(c, "standard"), low: suppliesFor(c, "low") },
      note: "Fees and max supply are permanent. The starting market cap is the same for every supply.",
    },
    predictions: { currency: "USDC", creation_fee_usdc: POOL_CREATION_FEE_USDC, seeded_in_pool_usdc: POOL_SEED_USDC, creator_share_of_pool: "1%", platform_share_of_losing_stakes: "10%", withdrawal_fee: "5%" },
    swaps: { om_tokens: "0%", majors: "0.03%", other_tokens: "0.3%", omero_per_dollar: 1, tradable_networks: TRADABLE },
    referral: { levels: 1, share_of_platform_fee: "10% to 30% depending on the earning level", ambassadors: `${AMBASSADOR_SHARE_PCT}% to ${AMBASSADOR_MAX_PCT}%`, ambassador_rule: "no new person for 2 months: the status stops", ambassador_applications: "https://omdot.fun/ambassadors" },
    earning_levels: { counted_since: LEVELS_START, names: EARNING_LEVELS.map((l) => ({ name: l.name, from_usd: l.min, referral_share: `${l.share}%` })), note: "Bonuses are checked by the team and never exceed 5% of what the person earned." },
    omero: {
      what: "Reward points, not money: they cannot be withdrawn or sold.",
      community_cost: COMMUNITY_COST_OMERO,
      squad: { cost: SQUAD_COST, creator_must_hold_usd: SQUAD_CREATE_MIN_USD, member_must_hold_usd: SQUAD_MIN_USD },
      card_packs: { prices: PACKS.map((p) => ({ name: p.name, omero: p.price })), odds: ODDS.map((o) => ({ rarity: o.rarity, chance: o.chance, gives_times_price: o.mult })), note: "On average a pack gives back less than it costs." },
    },
    aura: "$AURA is the token of the Sefaco games: it is for playing, never for investing.",
    clt: CLT_MINT ? { address: CLT_MINT } : "The new $CLT (ClawdTrust) is not launched yet. Any token with this name is not the official one.",
    pages: { faq: "https://omdot.fun/faq", policy: "https://omdot.fun/policy", guide: "https://omdot.fun/guide" },
  };
}

export const INFO_TOOLS: McpTool[] = [
  {
    name: "get_platform_info",
    description: "Current rules, fees, costs and limits of OMdotfun: token launch (fees, max supplies), predictions, swaps, referral, earning levels, Omero, card packs, $AURA and $CLT. Call it before answering a question about how OMdotfun works or what something costs.",
    readOnly: true,
    inputSchema: S({}),
    run: () => platformInfo(),
  },
  {
    name: "list_games",
    description: "Games shown on the OMdotfun Gaming page (partner Sefaco): name, description, category, status (live or soon), plays and link to sefaco.xyz.",
    readOnly: true,
    inputSchema: S({}),
    run: async (_a, ctx) => ({ games: ((await ok(await gamesRoute(req(ctx, "/api/games")))).games as Record<string, unknown>[]).map(({ name, description, category, status, plays, url }) => ({ name, description, category, status, plays, url })) }),
  },
  {
    name: "get_token_cards",
    description: "$WARREN, $AURA and $CLT held by a Solana wallet, as on its OMdotfun profile (amount and value in $). null = could not be read. A token missing from the answer is not launched yet.",
    readOnly: true,
    inputSchema: S({ wallet: { type: "string", description: "Solana wallet" } }, ["wallet"]),
    run: async (a, ctx) => {
      const w = String(a.wallet ?? "");
      if (w.startsWith("0x") || !WALLET.test(w)) throw new ToolError("wallet must be a valid Solana address");
      return ok(await holdingsRoute(req(ctx, `/api/profile/holdings?wallet=${w}`)));
    },
  },
  {
    name: "get_earning_level",
    description: "Public earning level of a wallet on OMdotfun (16 levels, Puppy to Omero Legend, counted since December 27, 2026) and the next one. No amount earned is given.",
    readOnly: true,
    inputSchema: S({ wallet: { type: "string", description: "Solana or 0x wallet" } }, ["wallet"]),
    run: async (a, ctx) => {
      const w = String(a.wallet ?? "");
      if (!WALLET.test(w)) throw new ToolError("wallet must be a valid address");
      const level = Number((await ok(await levelsRoute(req(ctx, `/api/levels?wallet=${w}`)))).level ?? levelFor(0));
      const next = EARNING_LEVELS[level + 1];
      return { level: level + 1, of: EARNING_LEVELS.length, name: EARNING_LEVELS[level]?.name ?? null, referral_share: `${EARNING_LEVELS[level]?.share ?? 10}%`, next: next ? { name: next.name, from_usd_earned: next.min } : null };
    },
  },
];
