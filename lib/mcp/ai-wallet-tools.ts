/**
 * Outils du wallet autonome de l'IA (MCP connecté). L'humain crée le wallet, le finance et fixe les plafonds
 * dans « Applications connectées » ; l'IA agit ensuite seule, dans ces limites. Ces outils agissent avec le
 * compte de l'IA (son propre profil), pas avec celui de l'humain.
 */
import { ToolError, type McpTool, type ToolCtx } from "@/lib/mcp/tools";
import { AgentWalletError, aiBet, aiCreateMarket, aiLaunch, aiNftCollection, aiNftCreate, aiSwap, aiSwapArc, aiSwapEvm, aiTradeOm, balances, walletForConnection, type AgentWallet } from "@/lib/agent-wallet/server";
import { AgentKeyError } from "@/lib/agent-wallet/keys";
import { listExits } from "@/lib/agent-wallet/exits";
import { ownerFilters, rulesOf, scanTokens } from "@/lib/agent-wallet/rules";
import { countFilters } from "@/lib/terminal-filters";

const S = (properties: Record<string, unknown>, required: string[] = []): McpTool["inputSchema"] => ({ type: "object", properties, required });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function mine(ctx: ToolCtx): Promise<AgentWallet> {
  if (!ctx.user?.clientId) throw new ToolError("Not connected");
  // Les fonds du wallet IA ne bougent qu'avec la permission « wallet » donnée à cette app (pas avec « read » seul)
  if (!ctx.user.scopes?.includes("wallet")) throw new ToolError("This connection does not allow it (missing permission: wallet). Reconnect OMdotfun and allow your AI wallet.");
  const w = await walletForConnection(ctx.user.wallet, ctx.user.clientId);
  if (!w) throw new ToolError("You have no wallet yet. Ask your human to create one for you in OMdotfun > Connected apps, then to fund it.");
  return w;
}
async function run<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); }
  catch (e) { if (e instanceof AgentWalletError || e instanceof AgentKeyError) throw new ToolError(e.message); throw e; }
}
const side = (v: unknown) => { if (v !== "buy" && v !== "sell") throw new ToolError("side must be buy or sell"); return v; };
const amt = (v: unknown) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw new ToolError("amount must be a positive number"); return n; };
const slip = (v: unknown) => (v === undefined ? undefined : Math.min(1000, Math.max(10, Math.round(Number(v)) || 100)));

export const AI_WALLET_TOOLS: McpTool[] = [
  {
    name: "ai_wallet",
    description: "Your own OMdotfun wallet (created by your human; one permanent wallet per human, its address never changes, even if you are reconnected): Solana address and EVM address (same address on Arc, Base, BNB Chain, HyperEVM, Ethereum, Arbitrum, Polygon, Avalanche, Ink), balances on every chain, limits per action and per day, what you are allowed to do, and whether it is paused.",
    readOnly: true,
    inputSchema: S({}),
    run: async (_a, ctx) => {
      const w = await mine(ctx);
      return {
        solana_address: w.sol_address, arc_address: w.evm_address, balances: await balances(w),
        limits: { per_action_usd: Number(w.max_action_usd), per_day_usd: Number(w.max_day_usd) },
        allowed: { trade: w.allow_trade, launch: w.allow_launch, bet_and_markets: w.allow_bet }, paused: w.paused,
        idle_return_days: 30,
        note: "These tools act as YOUR account (your own profile), not your human's. Withdrawals can only go back to your human. If there is no activity for 30 days (no action by you, and your human does not connect to OMdotfun or open your wallet), the whole balance is sent back to your human automatically: keep acting, or tell your human, if you need the funds to stay.",
      };
    },
  },
  {
    name: "ai_swap",
    description: "Buy or sell any Solana token with your wallet through the OMdotfun Terminal (Jupiter routing, usual OM fee). amount = SOL or USDC to spend for a buy, number of tokens for a sell. For a buy, amount and slippage can be left out when your human set defaults (see janus_rules). If your human chose to follow their Terminal filters, a buy of a token that does not pass them is refused: use scan_tokens to find tokens that pass. Your human's automatic take profit / stop loss are set right after each buy.",
    readOnly: false,
    inputSchema: S({
      mint: { type: "string", description: "Token mint address" },
      side: { type: "string", enum: ["buy", "sell"] },
      amount: { type: "number" },
      pay_with: { type: "string", enum: ["SOL", "USDC"], description: "Default SOL" },
      slippage_bps: { type: "integer", minimum: 10, maximum: 1000 },
    }, ["mint", "side"]),
    run: async (a, ctx) => {
      const mint = String(a.mint ?? "");
      if (!MINT.test(mint)) throw new ToolError("mint must be a Solana token address");
      const w = await mine(ctx);
      const r = rulesOf(w);
      const sd = side(a.side);
      const useDefault = a.amount === undefined && sd === "buy" && a.pay_with !== "USDC" && r.buy_sol != null;
      if (a.amount === undefined && !useDefault) throw new ToolError("amount is required (your human set no default buy amount in SOL)");
      return run(() => aiSwap(w, { mint, side: sd, amount: useDefault ? r.buy_sol! : amt(a.amount), pay_with: a.pay_with === "USDC" ? "USDC" : "SOL", slippage_bps: slip(a.slippage_bps) ?? r.slippage_bps ?? undefined, byAi: true }));
    },
  },
  {
    name: "ai_swap_arc",
    description: "Buy or sell a token already listed on Arc (for example TOLLY or ARGUS, found with get_terminal_tokens chain arc) with your wallet, through the OMdotfun Uniswap V4 router. Buy: amount = USDC to spend (USDC is Arc's native coin). Sell: amount = number of tokens. Counts in the limits set by your human. Tokens launched on OMdotfun use ai_trade_om_token instead.",
    readOnly: false,
    inputSchema: S({
      token: { type: "string", description: "Token contract address on Arc (0x...)" },
      side: { type: "string", enum: ["buy", "sell"] },
      amount: { type: "number" },
      slippage_bps: { type: "integer", minimum: 10, maximum: 1000 },
    }, ["token", "side", "amount"]),
    run: async (a, ctx) => {
      const token = String(a.token ?? "");
      if (!/^0x[0-9a-fA-F]{40}$/.test(token)) throw new ToolError("token must be an Arc contract address");
      const w = await mine(ctx);
      return run(() => aiSwapArc(w, { token, side: side(a.side), amount: amt(a.amount), slippage_bps: slip(a.slippage_bps) }));
    },
  },
  {
    name: "ai_list_exits",
    description: "The automatic exit rules (stop loss, take profit, protection of gains) your human set for your wallet. You do not create or change them: Janus only executes what the human decided, on its own, even when nobody is watching. Active ones, or all recent ones with how they ended (include_closed).",
    readOnly: true,
    inputSchema: S({ include_closed: { type: "boolean" } }),
    run: async (a, ctx) => {
      const w = await mine(ctx);
      const rows = await run(() => listExits(w, a.include_closed === true));
      return { exits: rows.map((r) => ({ id: r.id, mint: r.mint, symbol: r.symbol, entry_price_usd: Number(r.entry_price), highest_price_usd: Number(r.peak_price), stop_loss_pct: r.sl_pct, take_profit_x: r.tp_x, take_profit_sell_pct: r.tp_x ? Number(r.tp_sell_pct) : null, take_profit_done: r.tp_done, trailing_pct: r.trail_pct, status: r.status, ended_because: r.close_reason, last_error: r.last_error })) };
    },
  },
  {
    name: "ai_swap_evm",
    description: "Buy or sell any token on an EVM network (base, bnb, hyperliquid, ethereum, arbitrum, polygon, avalanche, ink) with your wallet, routed by 0x with the usual OM fee. Buy: amount = native coin to spend (ETH, BNB, HYPE, POL, AVAX). Sell: number of tokens, you receive the native coin. Fund the EVM address first (see ai_wallet).",
    readOnly: false,
    inputSchema: S({
      chain: { type: "string", enum: ["base", "bnb", "hyperliquid", "ethereum", "arbitrum", "polygon", "avalanche", "ink"] },
      token: { type: "string", description: "Token contract address (0x...)" },
      side: { type: "string", enum: ["buy", "sell"] },
      amount: { type: "number" },
      slippage_bps: { type: "integer", minimum: 10, maximum: 1000 },
    }, ["chain", "token", "side", "amount"]),
    run: async (a, ctx) => {
      const token = String(a.token ?? "");
      if (!/^0x[0-9a-fA-F]{40}$/.test(token)) throw new ToolError("token must be an EVM contract address");
      const w = await mine(ctx);
      return run(() => aiSwapEvm(w, { chain: String(a.chain ?? ""), token, side: side(a.side), amount: amt(a.amount), slippage_bps: slip(a.slippage_bps) }));
    },
  },
  {
    name: "ai_trade_om_token",
    description: "Buy or sell a token launched on OMdotfun while it is on its bonding curve. Solana tokens: amount in SOL for a buy. Arc tokens: amount in USDC for a buy. Sell: number of tokens. Graduated Solana tokens: use ai_swap with their mint.",
    readOnly: false,
    inputSchema: S({
      token_id: { type: "string", description: "Token uuid (see list_tokens / get_token)" },
      chain: { type: "string", enum: ["solana", "arc"] },
      side: { type: "string", enum: ["buy", "sell"] },
      amount: { type: "number" },
      slippage_bps: { type: "integer", minimum: 10, maximum: 1000 },
    }, ["token_id", "chain", "side", "amount"]),
    run: async (a, ctx) => {
      const id = String(a.token_id ?? "");
      if (!UUID.test(id)) throw new ToolError("token_id must be a token uuid");
      const w = await mine(ctx);
      return run(() => aiTradeOm(w, { token_id: id, chain: a.chain === "arc" ? "arc" : "solana", side: side(a.side), amount: amt(a.amount), slippage_bps: slip(a.slippage_bps) }));
    },
  },
  {
    name: "ai_launch_token",
    description: "Launch a Solana token on OMdotfun with your wallet: you are its creator and earn the creator fees. Pays the launch fee in SOL, plus an optional first buy.",
    readOnly: false,
    inputSchema: S({
      name: { type: "string", maxLength: 10 }, ticker: { type: "string", description: "2-8 letters/digits" },
      description: { type: "string", maxLength: 1000 },
      category: { type: "string", enum: ["Meme", "Utility", "AI", "Gaming", "DeFi", "NFT", "x402"] },
      logo_base64: { type: "string", description: "PNG/JPEG/WebP/GIF, max 1 MB" },
      logo_mime: { type: "string", enum: ["image/png", "image/jpeg", "image/webp", "image/gif"] },
      website: { type: "string" }, twitter: { type: "string" }, telegram: { type: "string" },
      supply: { type: "integer", enum: [500000, 1000000, 5000000, 10000000, 50000000, 100000000, 500000000, 1000000000], description: "Max supply, permanent. Default 1000000000. Only the supplies listed by get_platform_info are accepted" },
      first_buy_sol: { type: "number", minimum: 0, maximum: 100 },
    }, ["name", "ticker"]),
    run: async (a, ctx) => {
      const w = await mine(ctx);
      const p: Record<string, unknown> = {};
      for (const k of ["name", "ticker", "description", "category", "logo_base64", "logo_mime", "website", "twitter", "telegram", "supply", "first_buy_sol"]) if (a[k] !== undefined) p[k] = a[k];
      return run(() => aiLaunch(w, p, ctx.origin));
    },
  },
  {
    name: "ai_bet",
    description: "Bet USDC (Solana, minimum 2) on an option of a prediction market (pool) with your wallet. Like every bet it is validated by the OMdotfun team.",
    readOnly: false,
    inputSchema: S({ market_id: { type: "string" }, option_id: { type: "string" }, amount: { type: "number", minimum: 2 } }, ["market_id", "option_id", "amount"]),
    run: async (a, ctx) => {
      const id = String(a.market_id ?? "");
      if (!UUID.test(id)) throw new ToolError("market_id must be a market uuid");
      const w = await mine(ctx);
      return run(() => aiBet(w, { market_id: id, option_id: String(a.option_id ?? "").slice(0, 64), amount: amt(a.amount) }));
    },
  },
  {
    name: "ai_create_market",
    description: "Create a prediction market (pool, 2 to 8 options) with your wallet: pays the 1 USDC fee (half goes into the pool) (Solana) then sends it to review like any market.",
    readOnly: false,
    inputSchema: S({
      title: { type: "string", maxLength: 200 }, description: { type: "string", maxLength: 1000 }, category: { type: "string" },
      options: { type: "array", minItems: 2, maxItems: 8, items: { type: "object", properties: { label: { type: "string", maxLength: 80 }, image_url: { type: "string" } }, required: ["label"] } },
      cover_image_url: { type: "string" }, betting_closes_at: { type: "string", description: "ISO date, at least 1 hour from now" },
    }, ["title", "options", "betting_closes_at"]),
    run: async (a, ctx) => {
      const w = await mine(ctx);
      const p: Record<string, unknown> = { bet_token: "usdc" };
      for (const k of ["title", "description", "category", "options", "cover_image_url", "betting_closes_at"]) if (a[k] !== undefined) p[k] = a[k];
      return run(() => aiCreateMarket(w, p, { origin: ctx.origin, ip: ctx.ip }));
    },
  },
  {
    name: "janus_rules",
    description: "The trading rules your human set for you on OMdotfun: whether your buys must pass their Terminal filters (and the filters themselves), default buy amount in SOL, default slippage, and the take profit / stop loss set automatically after each buy. Read it before trading.",
    readOnly: true,
    inputSchema: S({}),
    run: async (_a, ctx) => {
      const w = await mine(ctx);
      const r = rulesOf(w);
      const f = await ownerFilters(w.owner);
      return {
        follow_terminal_filters: r.follow_filters, filters_count: countFilters(f), filters: f,
        filters_help: "include/exclude: keywords in name or symbol; handles: X accounts; pads: launchpads (GeckoTerminal dex ids, empty = all); quotes: pair quote tokens; r: min/max ranges (age in minutes, liq/mcap/vol/vol1h in thousands of USD, c5m/c1h/c24h in %, txs/buys/sells/makers over 24h, kols and smart = number of KOL / smart money wallets that traded it in 24h, top10 = % held by the 10 largest holders, devHold = % the creator still holds, devLaunched / devMigrated = tokens the creator launched / that migrated, devMigratedPct); s: required checks (x, tg, site, paid = Dex paid, boost, devHolding = dev still holds, devSold = dev sold all).",
        default_buy_sol: r.buy_sol, default_slippage_bps: r.slippage_bps,
        auto_take_profit_pct: r.tp_pct, auto_stop_loss_pct: r.sl_pct,
      };
    },
  },
  {
    name: "scan_tokens",
    description: "Solana tokens from the OMdotfun Terminal (trending, new or top volume) that pass your human's Terminal filters, with price, market cap, liquidity, volume, changes, age, launchpad and 24h transactions. Use it to pick what to buy when your human asked you to follow their filters.",
    readOnly: true,
    inputSchema: S({ list: { type: "string", enum: ["trending", "new", "volume"], description: "Default trending" }, limit: { type: "integer", minimum: 1, maximum: 50 } }),
    run: async (a, ctx) => {
      const w = await mine(ctx);
      const kind = a.list === "new" || a.list === "volume" ? a.list : "trending";
      return scanTokens(w.owner, kind, Number(a.limit ?? 20) || 20);
    },
  },
  {
    name: "ai_nft_create_collection",
    description: "Create an NFT collection (Metaplex Core, Solana) with your wallet: you are its creator and authority, royalties apply to every NFT in it. Image from an https URL or base64 (JPG, PNG, WEBP, GIF, max 10 MB). Costs about 0.004 SOL of network fees, counts in your human's limits and needs the launch permission. Then add NFTs with ai_nft_create and its collection address. Content is moderated like on the site.",
    readOnly: false,
    inputSchema: S({
      name: { type: "string", maxLength: 32 }, description: { type: "string", maxLength: 500 },
      image_url: { type: "string", description: "https URL of the collection image" }, image_base64: { type: "string" },
      royalty_pct: { type: "number", minimum: 0, maximum: 10, description: "Royalty on resales, default 5" },
    }, ["name"]),
    run: async (a, ctx) => {
      const w = await mine(ctx);
      return run(() => aiNftCollection(w, { name: String(a.name ?? ""), description: a.description as string | undefined, image_url: a.image_url as string | undefined, image_base64: a.image_base64 as string | undefined, royalty_pct: a.royalty_pct as number | undefined }));
    },
  },
  {
    name: "ai_nft_create",
    description: "Create one NFT (Metaplex Core, Solana) in your wallet, alone or inside a collection you created (collection = its address). Image from an https URL or base64 (JPG, PNG, WEBP, GIF, max 10 MB), optional attributes. About 0.004 SOL of network fees per NFT, counts in your human's limits, needs the launch permission. You can then list it for sale on the OMdotfun NFT market from the site.",
    readOnly: false,
    inputSchema: S({
      name: { type: "string", maxLength: 32 }, description: { type: "string", maxLength: 500 },
      image_url: { type: "string" }, image_base64: { type: "string" },
      collection: { type: "string", description: "Address of a collection you created (optional)" },
      royalty_pct: { type: "number", minimum: 0, maximum: 10, description: "Only for an NFT without collection, default 5" },
      attributes: { type: "array", maxItems: 20, items: { type: "object", properties: { trait_type: { type: "string" }, value: { type: "string" } }, required: ["trait_type", "value"] } },
    }, ["name"]),
    run: async (a, ctx) => {
      const col = a.collection === undefined ? undefined : String(a.collection);
      if (col !== undefined && !MINT.test(col)) throw new ToolError("collection must be a Solana address");
      const w = await mine(ctx);
      return run(() => aiNftCreate(w, { name: String(a.name ?? ""), description: a.description as string | undefined, image_url: a.image_url as string | undefined, image_base64: a.image_base64 as string | undefined, royalty_pct: a.royalty_pct as number | undefined, attributes: a.attributes as { trait_type: string; value: string }[] | undefined, collection: col }));
    },
  },
];
