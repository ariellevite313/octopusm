import { isAdminCaller } from "@/lib/auth/is-admin";
import { DEFAULT_SUPPLY, parseSupplyConfigs, suppliesFor } from "@/lib/launch-supply";
import { NextResponse } from "next/server";
import { DOGE_MINT } from "@/lib/solana/doge";
import { PAIR_QUOTES, pairQuoteByMint } from "@/lib/solana/quotes";
import { nameTickerError } from "@/lib/launch/name-rules";
import { createAdminClient } from "@/lib/supabase/server";
import { checkNameAvailability, isProtectedName } from "@/services/launchpad-service";
import { verifyTokenCreator, type CreatorVerdict } from "@/lib/launch/verify-creator";
import { requireWallet } from "@/lib/social/session";
import { reservedTicker } from "@/lib/launch/reserved-tickers";
import { looksLikePdf, isOwnWhitepaperUrl, MAX_LOGO_BYTES, MAX_WHITEPAPER_BYTES } from "@/lib/launch/whitepaper";
import { XSTOCK_LAUNCH_ENABLED } from "@/lib/solana/xstocks";

// Max file sizes
const VALID_LOGO_TYPES     = new Set(["image/jpeg","image/png","image/webp","image/gif"]);

const VALID_CATEGORIES = new Set(["Meme","Utility","AI","Gaming","DeFi","NFT","x402"]);

function isValidUrl(s: string | null | undefined): boolean {
  if (!s) return true; // optional fields
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:"; }
  catch { return false; }
}

type FeeRecipient = { address: string; share_pct: number };

type CreatePayload = {
  name: string;
  ticker: string;
  category: string;
  logo_url?: string;
  whitepaper_url?: string;
  description: string;
  website: string;
  twitter: string;
  telegram: string;
  discord?: string;
  other_social?: string;
  supply: number;
  creator_fee_pct: 1;
  fee_recipients: FeeRecipient[];
  share_top100: boolean;
  share_top100_pct: number;
  first_buy_enabled: boolean;
  first_buy_amount: number;
  is_scheduled: boolean;
  scheduled_at: string | null;
  creator_wallet: string;
  // Arc EVM fields (arc_token_address stocké dans mint_address)
  chain?: "solana" | "arc";
  arc_token_address?: string;
  arc_launch_id?: string;
  arc_tx_hash?: string;
  arc_creation_block?: number | null;
  // V3LPVault + FeeDistributor (Arc uniquement)
  vault_address?: string | null;
  fee_distributor_address?: string | null;
  holder_rewards?: boolean;
  // Stock-paired
  quote_asset?: string | null;
  stock_symbol?: string | null;
  // Solana : niveau de frais ("standard" = config actuelle, "low" = frais 1,25 %, créateur 0,5 %)
  sol_fee_tier?: "standard" | "low";
  /** Paire d'un lancement Solana : SOL (défaut) ou DOGE sur Solana (DSOL-20) */
  sol_quote?: "sol" | "doge" | "pepe" | "clt";
};

export async function POST(req: Request) {
  const sess = await requireWallet();
  if ("error" in sess) return sess.error;
  try {
    const form = await req.formData();
    const rawPayload = form.get("payload");
    if (typeof rawPayload !== "string") {
      return NextResponse.json({ error: "Missing payload" }, { status: 400 });
    }

    const payload = JSON.parse(rawPayload) as CreatePayload;

    // ── Validation ──────────────────────────────────────────────────────────
    if (!payload.name?.trim())        return NextResponse.json({ error: "Name is required" }, { status: 400 });
    if (!payload.ticker?.trim())      return NextResponse.json({ error: "Ticker is required" }, { status: 400 });
    { const e = nameTickerError(payload.name, payload.ticker); if (e) return NextResponse.json({ error: e }, { status: 400 }); }
    if (!payload.creator_wallet)      return NextResponse.json({ error: "Wallet not provided" }, { status: 400 });
    // Le créateur est toujours le wallet de la session, jamais une valeur du client.
    if (payload.creator_wallet.toLowerCase() !== sess.wallet.toLowerCase()) {
      return NextResponse.json({ error: "Not your wallet" }, { status: 403 });
    }

    // Tickers DRC-20 réservés : seule l'équipe du projet (wallet validé par l'admin) peut les lancer
    {
      const r = await reservedTicker(payload.ticker, sess.wallet);
      if (r.reserved && !r.allowed) {
        return NextResponse.json({ error: "This ticker is reserved for its DRC-20 team. Submit a request to launch it.", code: "reserved_ticker" }, { status: 403 });
      }
    }
    // $CLT / ClawdTrust : seul un admin connecté peut le lancer
    const team = isProtectedName(payload.name) || isProtectedName(payload.ticker) ? await isAdminCaller().catch(() => false) : false;
    if (isProtectedName(payload.name, team) || isProtectedName(payload.ticker, team)) {
      return NextResponse.json({ error: "This name or ticker is reserved" }, { status: 409 });
    }

    // Stock-paired on Arc is disabled (xStocks not yet live on Arc testnet).
    // On Solana, Meteora DBC now supports xStock quote tokens, allowed.
    if (payload.chain === "arc" && (payload.quote_asset || payload.stock_symbol)) {
      return NextResponse.json({ error: "Stock-paired tokens are not available on Arc yet" }, { status: 403 });
    }

    // Même forme que ce qui sera enregistré : sans espaces autour (sinon « Miauricio  » passait la vérification
    // puis butait sur la règle d'unicité de la base)
    payload.name = String(payload.name ?? "").trim();
    payload.ticker = String(payload.ticker ?? "").trim();
    const { nameAvailable, tickerAvailable } = await checkNameAvailability(payload.name, payload.ticker, team);
    if (!nameAvailable)   return NextResponse.json({ error: "Name is already taken" }, { status: 409 });
    if (!tickerAvailable) return NextResponse.json({ error: "Ticker is already taken" }, { status: 409 });

    if (!VALID_CATEGORIES.has(payload.category)) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 });
    }
    if (payload.sol_fee_tier !== undefined && payload.sol_fee_tier !== "standard" && payload.sol_fee_tier !== "low") {
      return NextResponse.json({ error: "Invalid fee level" }, { status: 400 });
    }
    if (payload.sol_fee_tier === "low" && (payload.chain === "arc" || !process.env.DBC_CONFIG_KEY_LOW)) {
      return NextResponse.json({ error: "This fee level is not available" }, { status: 400 });
    }
    // Offre : 1 milliard, ou une offre qui a sa config Meteora (Solana, paire SOL). Ailleurs, les contrats créent 1 milliard.
    const plainSol = payload.chain !== "arc" && !payload.stock_symbol && (!payload.sol_quote || payload.sol_quote === "sol");
    if (payload.supply !== DEFAULT_SUPPLY && !(plainSol && suppliesFor(parseSupplyConfigs(process.env.DBC_SUPPLY_CONFIGS), payload.sol_fee_tier === "low" ? "low" : "standard").includes(payload.supply))) {
      return NextResponse.json({ error: "This max supply is not available" }, { status: 400 });
    }
    if (payload.creator_fee_pct !== 1) {
      return NextResponse.json({ error: "Creator fee must be 1%" }, { status: 400 });
    }

    // Lancement programmé : retiré pour le moment (l'activation automatique n'est pas garantie sur le serveur).
    if (payload.is_scheduled) {
      return NextResponse.json({ error: "Scheduled launches are not available right now" }, { status: 400 });
    }
    // Partage des frais et part du top 100 : retirés pour le moment (jamais appliqués on-chain).
    payload.fee_recipients = [];
    payload.share_top100 = false;
    if (payload.chain !== "arc" && payload.stock_symbol && !XSTOCK_LAUNCH_ENABLED) {
      return NextResponse.json({ error: "Stock-paired launches are coming soon" }, { status: 403 });
    }
    // xStock : pas de premier achat (non pris en charge), même si le formulaire en garde un.
    if (payload.stock_symbol) payload.first_buy_enabled = false;

    if (payload.is_scheduled) {
      if (!payload.scheduled_at) {
        return NextResponse.json({ error: "scheduled_at is required for scheduled launches" }, { status: 400 });
      }
      const scheduledMs = new Date(payload.scheduled_at).getTime();
      if (isNaN(scheduledMs) || scheduledMs < Date.now() + 60 * 60 * 1000) {
        return NextResponse.json({ error: "Scheduled date must be at least 1 hour in the future" }, { status: 400 });
      }
    }

    // DSOL-20 : paire DOGE sur Solana (sans xStock), seulement si la config Meteora en DOGE existe
    const isDoge = payload.sol_quote === "doge";
    if (isDoge) {
      if (payload.chain === "arc" || payload.stock_symbol) return NextResponse.json({ error: "DOGE pair is only for Solana launches" }, { status: 400 });
      if (!process.env.DBC_CONFIG_KEY_DOGE || (payload.sol_fee_tier === "low" && !process.env.DBC_CONFIG_KEY_DOGE_LOW)) {
        return NextResponse.json({ error: "DOGE launches are not available yet" }, { status: 403 });
      }
      payload.quote_asset = DOGE_MINT;
      if (payload.first_buy_enabled && (payload.first_buy_amount < 1 || payload.first_buy_amount > 1_000_000)) {
        return NextResponse.json({ error: "First buy amount must be between 1 and 1,000,000 DOGE" }, { status: 400 });
      }
    } else if (payload.sol_quote === "pepe" || payload.sol_quote === "clt") {
      // Paire PEPE ou ClawdTrust (CLT) sur Solana : même règle que DOGE, avec leur propre config Meteora
      const pq = PAIR_QUOTES[payload.sol_quote];
      if (payload.chain === "arc" || payload.stock_symbol) return NextResponse.json({ error: `${pq.symbol} pair is only for Solana launches` }, { status: 400 });
      if (!process.env[pq.configEnv] || (payload.sol_fee_tier === "low" && !process.env[`${pq.configEnv}_LOW`])) {
        return NextResponse.json({ error: `${pq.symbol} launches are not available yet` }, { status: 403 });
      }
      payload.quote_asset = pq.mint;
      const [lo, hi] = pq.firstBuy;
      if (payload.first_buy_enabled && (payload.first_buy_amount < lo || payload.first_buy_amount > hi)) {
        return NextResponse.json({ error: `First buy amount must be between ${lo.toLocaleString("en-US")} and ${hi.toLocaleString("en-US")} ${pq.symbol}` }, { status: 400 });
      }
    } else if (pairQuoteByMint(payload.quote_asset)) payload.quote_asset = null;
    const pairMint = isDoge ? DOGE_MINT : pairQuoteByMint(payload.quote_asset)?.mint ?? null;

    // First buy amount must be between 0.01 and 100 SOL (Solana only)
    if (!pairMint && payload.chain !== "arc" && payload.first_buy_enabled && (payload.first_buy_amount < 0.01 || payload.first_buy_amount > 100)) {
      return NextResponse.json({ error: "First buy amount must be between 0.01 and 100 SOL" }, { status: 400 });
    }

    // Arc: arc_token_address is required
    if (payload.chain === "arc" && !payload.arc_token_address) {
      return NextResponse.json({ error: "arc_token_address is required for Arc tokens" }, { status: 400 });
    }

    // Arc: the token goes live immediately, so the creator must match the factory contract.
    // We never trust the wallet sent by the client: read it from the chain.
    let creatorVerdict: CreatorVerdict = "unverified";
    if (payload.chain === "arc") {
      creatorVerdict = await verifyTokenCreator({
        chain:          "arc",
        mint_address:   payload.arc_token_address,
        arc_launch_id:  payload.arc_launch_id,
        creator_wallet: payload.creator_wallet,
      });
      if (creatorVerdict !== "ok" || !payload.arc_launch_id) {
        return NextResponse.json({ error: creatorVerdict === "mismatch" ? "Creator wallet does not match the on-chain token creator" : "Could not verify the token on-chain, retry in a moment" }, { status: creatorVerdict === "mismatch" ? 403 : 503 });
      }
      // The same on-chain token cannot be registered twice
      const adminCheck = createAdminClient() as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      const { data: dup } = await adminCheck
        .from("launchpad_tokens")
        .select("id")
        .ilike("mint_address", payload.arc_token_address!)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return NextResponse.json({ error: "This token is already registered" }, { status: 409 });
      }
    }

    // Validate social URLs server-side, reject javascript: and other non-http(s) schemes
    const socialFields = ["website", "twitter", "telegram", "discord", "other_social"] as const;
    for (const field of socialFields) {
      const val = (payload as Record<string, unknown>)[field] as string | undefined;
      if (val && !isValidUrl(val)) {
        return NextResponse.json({ error: `Invalid URL for ${field}` }, { status: 400 });
      }
    }

    // ── File upload ─────────────────────────────────────────────────────────
    let logo_url: string | null = null;
    let whitepaper_url: string | null = null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adminUpload = createAdminClient() as any;

    const logoFile = form.get("logo");
    if (logoFile instanceof Blob && logoFile.size > 0) {
      if (!VALID_LOGO_TYPES.has(logoFile.type)) {
        return NextResponse.json({ error: "Unsupported logo format. Use PNG, JPG, WebP, or GIF" }, { status: 400 });
      }
      if (logoFile.size > MAX_LOGO_BYTES) {
        return NextResponse.json({ error: "Logo too large (max 1 MB)" }, { status: 400 });
      }
      const ext  = logoFile.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const buf  = await logoFile.arrayBuffer();
      const { error: uploadErr } = await adminUpload.storage
        .from("market-images")
        .upload(path, buf, { contentType: logoFile.type, upsert: false });
      if (uploadErr) {
        console.error("Logo upload error:", uploadErr.message);
      } else {
        const { data: urlData } = adminUpload.storage.from("market-images").getPublicUrl(path);
        logo_url = urlData.publicUrl;
      }
    }

    // Arc : le logo a déjà été envoyé avant la transaction (son URL est écrite sur la chaîne).
    // On ne l'accepte que s'il vient de notre propre stockage.
    if (!logo_url && typeof payload.logo_url === "string") {
      const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
      if (base && payload.logo_url.startsWith(`${base}/storage/v1/object/public/market-images/`)) logo_url = payload.logo_url;
    }

    const pdfFile = form.get("whitepaper");
    if (pdfFile instanceof Blob && pdfFile.size > 0) {
      if (pdfFile.size > MAX_WHITEPAPER_BYTES) {
        return NextResponse.json({ error: "PDF too large (max 1 MB). Compress it first, for example with ilovepdf.com" }, { status: 400 });
      }
      const pdfPath = `whitepapers/${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`;
      const pdfBuf  = await pdfFile.arrayBuffer();
      if (!looksLikePdf(pdfBuf)) {
        return NextResponse.json({ error: "The whitepaper is not a valid PDF" }, { status: 400 });
      }
      const { error: pdfErr } = await adminUpload.storage
        .from("market-images")
        .upload(pdfPath, pdfBuf, { contentType: "application/pdf", upsert: false });
      if (pdfErr) {
        console.error("Whitepaper upload error:", pdfErr.message);
      } else {
        const { data: pdfUrl } = adminUpload.storage.from("market-images").getPublicUrl(pdfPath);
        whitepaper_url = pdfUrl.publicUrl;
      }
    }
    // Whitepaper déjà envoyé avant la transaction : accepté seulement s'il vient de notre stockage.
    if (!whitepaper_url && isOwnWhitepaperUrl(payload.whitepaper_url)) whitepaper_url = payload.whitepaper_url;
    const hadWhitepaper = (pdfFile instanceof Blob && pdfFile.size > 0) || typeof payload.whitepaper_url === "string";

    // ── Insert token ────────────────────────────────────────────────────────
    // Mint keypair is generated lazily in prepare-tx (first Launch click)
    // so the CA is only revealed at launch time, not at creation time.
    const { data, error: insertError } = await adminUpload
      .from("launchpad_tokens")
      .insert({
        name:             payload.name.trim(),
        ticker:           payload.ticker.trim().toUpperCase(),
        category:         payload.category,
        description:      payload.description,
        logo_url,
        whitepaper_url,
        website:          payload.website || null,
        twitter:          payload.twitter || null,
        telegram:         payload.telegram || null,
        discord:          payload.discord  || null,
        other_social:     payload.other_social || null,
        supply:           payload.supply,
        // Informational only, on-chain fees are governed by DBC_CONFIG_KEY (3% total: 1% creator + 2% platform).
        // These fields do NOT affect the SDK call and are stored for audit purposes only.
        creator_fee_pct:  payload.creator_fee_pct,  // always 1
        platform_fee_pct: 2,
        fee_recipients:   payload.fee_recipients.length > 0 ? payload.fee_recipients : null,
        share_top100:     payload.share_top100,
        share_top100_pct: payload.share_top100 ? payload.share_top100_pct : null,
        first_buy_amount: payload.first_buy_enabled ? payload.first_buy_amount : null,
        is_scheduled:        payload.is_scheduled,
        scheduled_at:        payload.is_scheduled ? payload.scheduled_at : null,
        scheduled_paid_sol:  payload.is_scheduled ? 0.1 : null,
        creator_wallet:      payload.creator_wallet,
        creator_verified:    creatorVerdict === "ok",
        creator_verified_at: creatorVerdict === "ok" ? new Date().toISOString() : null,
        status:           payload.chain === "arc" ? "active" : "pending",
        is_tradeable:     payload.chain === "arc",
        chain:            payload.chain ?? "solana",
        // Arc EVM, réutilise mint_address pour l'adresse ERC-20
        ...(payload.chain === "arc" ? {
          mint_address:             payload.arc_token_address,
          arc_launch_id:            payload.arc_launch_id ?? null,
          arc_tx_hash:              payload.arc_tx_hash ?? null,
          arc_creation_block:       payload.arc_creation_block ?? null,
          vault_address:            payload.vault_address ?? null,
          fee_distributor_address:  payload.fee_distributor_address ?? null,
          holder_rewards:           payload.holder_rewards ?? false,
          quote_asset:              payload.quote_asset ?? null,
          stock_symbol:             payload.stock_symbol ?? null,
        } : {
          // Solana: store stock info if stock-paired
          sol_fee_tier: payload.sol_fee_tier === "low" ? "low" : "standard",
          ...(pairMint ? { quote_asset: pairMint } : {}),
          ...(payload.stock_symbol ? {
            stock_symbol: payload.stock_symbol,
            quote_asset:  payload.quote_asset ?? null,
          } : {}),
        }),
      })
      .select("id")
      .single();

    if (insertError || !data) {
      console.error("launchpad create error:", insertError);
      // Nom ou ticker déjà pris (règle d'unicité de la base) : message clair au lieu de « Database error »
      if ((insertError as { code?: string } | null)?.code === "23505") {
        const which = /ticker/i.test((insertError as { message?: string }).message ?? "") ? "ticker" : "name";
        return NextResponse.json({ error: which === "ticker" ? "This ticker is already taken" : "This name is already taken" }, { status: 409 });
      }
      return NextResponse.json({ error: "Database error" }, { status: 500 });
    }

    return NextResponse.json({
      id: (data as { id: string }).id,
      // L'envoi du whitepaper a échoué : le token est créé quand même, mais on le dit.
      ...(hadWhitepaper && !whitepaper_url ? { warning: "Whitepaper upload failed. You can add it later." } : {}),
    });

  } catch (err) {
    console.error("launchpad create unexpected error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
