#!/usr/bin/env node
/**
 * Crée UNE FOIS les configs Meteora (DBC) des offres (max supply) autres que 1 milliard, pour les lancements en SOL.
 * Chaque config copie la config SOL actuelle, lue sur la blockchain (frais, part du créateur, liquidité, départ, graduation) :
 * seul le nombre de tokens change. Le script s'arrête si une copie n'est pas fidèle.
 *
 *   node scripts/create-supply-configs.mjs --dry-run     (vérifie et affiche le coût, n'envoie rien)
 *   node scripts/create-supply-configs.mjs               (envoie, payé par le wallet de la plateforme)
 *   Options : --supplies 500000,1000000   --tier standard   (sinon : toutes les offres, les deux niveaux de frais)
 *
 * Les adresses créées sont écrites au fur et à mesure dans .env.local (ligne DBC_SUPPLY_CONFIGS) : relancer le script
 * ne crée que ce qui manque. Lit SOLANA_RPC_URL, PLATFORM_WALLET_SECRET, DBC_CONFIG_KEY et DBC_CONFIG_KEY_LOW (jamais affichés).
 */
import { Connection, Keypair, PublicKey, VersionedTransaction, sendAndConfirmTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import BN from "bn.js";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const ALL = [500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000, 500_000_000];
const WSOL = "So11111111111111111111111111111111111111112";
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const DRY = args.includes("--dry-run");
const supplies = opt("--supplies") ? opt("--supplies").split(",").map(Number) : ALL;
if (supplies.some((s) => !ALL.includes(s))) { console.error(`Supplies allowed: ${ALL.join(", ")}`); process.exit(1); }

const envFile = resolve(dirname(fileURLToPath(import.meta.url)), "..", ".env.local");
const readEnv = () => existsSync(envFile) ? Object.fromEntries(readFileSync(envFile, "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; })) : {};
const env = { ...readEnv(), ...(DRY ? process.env : {}) };
const tiers = [["standard", env.DBC_CONFIG_KEY], ["low", env.DBC_CONFIG_KEY_LOW]].filter(([t, k]) => k && (!opt("--tier") || opt("--tier") === t));
if (!env.SOLANA_RPC_URL || !tiers.length) { console.error("SOLANA_RPC_URL and DBC_CONFIG_KEY are required in .env.local"); process.exit(1); }

const sdk = await import("@meteora-ag/dynamic-bonding-curve-sdk");
const { DynamicBondingCurveClient, buildCurveWithMarketCap, getPriceFromSqrtPrice, BaseFeeMode } = sdk;
const connection = new Connection(env.SOLANA_RPC_URL, "confirmed");
const client = new DynamicBondingCurveClient(connection, "confirmed");

const MAX_SQRT = "79226673521066979257578248091";
const isqrt = (v) => { let x = v, y = (x + 1n) / 2n; while (y < x) { x = y; y = (x + v / x) / 2n; } return x; };
const ONE = 10n ** 24n;
/** Prix (racine) : divisé par √k. Liquidité : multipliée par √k, arrondie vers le bas pour ne jamais demander plus de tokens que l'offre. */
const scale = (v, supply, kind) => {
  const root = isqrt(BigInt(supply) * ONE * ONE / 1_000_000_000n), x = BigInt(v.toString());
  return new BN((kind === "price" ? (x * ONE + root - 1n) / root : x * root / ONE).toString());
};

const n = (x) => Number(x.toString());
const cap = (q, supply) => Number(getPriceFromSqrtPrice(q, 6, 9).toString()) * supply;
const fees = (f) => [f.creatorTradingFeePercentage, f.migrationOption, f.migrationFeeOption, f.collectFeeMode, f.activationType, f.tokenUpdateAuthority,
  f.partnerPermanentLockedLiquidityPercentage, f.partnerLiquidityPercentage, f.creatorPermanentLockedLiquidityPercentage, f.creatorLiquidityPercentage].join("/");

/** Paramètres de la nouvelle config, copiés de la config actuelle. Arrête tout si quelque chose ne peut pas être copié fidèlement. */
function copy(ref, supply) {
  const bad = (m) => { console.error(`STOP: ${m}. Nothing was sent for this supply.`); process.exit(1); };
  const base = ref.poolFees.baseFee;
  if (ref.quoteMint.toBase58() !== WSOL || ref.tokenDecimal !== 6 || ![0, 1].includes(ref.tokenType)) bad("the current config is not a plain SOL config");
  if (base.baseFeeMode !== BaseFeeMode.FeeSchedulerLinear || base.firstFactor || n(base.secondFactor) || n(base.thirdFactor)) bad("the current fee is not a fixed fee");
  if (n(ref.lockedVestingConfig.amountPerPeriod) || n(ref.lockedVestingConfig.cliffUnlockAmount) || ref.partnerLiquidityVestingInfo.isInitialized || ref.creatorLiquidityVestingInfo.isInitialized) bad("the current config has vesting");
  if (ref.curve.filter((p) => n(p.sqrtPrice)).length > 2 || n(ref.preMigrationTokenSupply) !== 1e15) bad("the current curve is not the usual one");
  const bps = n(base.cliffFeeNumerator) / 100_000;
  const initial = cap(ref.sqrtStartPrice, 1e9), quote = n(ref.migrationQuoteThreshold);
  // Règles copiées de la config actuelle (la courbe, elle, est remplacée juste après)
  const c = buildCurveWithMarketCap({
    token: { tokenType: ref.tokenType, tokenBaseDecimal: 6, tokenQuoteDecimal: 9, tokenAuthorityOption: ref.tokenUpdateAuthority, totalTokenSupply: supply, leftover: supply / 10 },
    fee: {
      baseFeeParams: { baseFeeMode: BaseFeeMode.FeeSchedulerLinear, feeSchedulerParam: { startingFeeBps: bps, endingFeeBps: bps, numberOfPeriod: 0, totalDuration: 0 } },
      dynamicFeeEnabled: !!ref.poolFees.dynamicFee.initialized, collectFeeMode: ref.collectFeeMode, creatorTradingFeePercentage: ref.creatorTradingFeePercentage,
      poolCreationFee: n(ref.poolCreationFee) / 1e9, enableFirstSwapWithMinFee: !!ref.enableFirstSwapWithMinFee,
    },
    migration: { migrationOption: ref.migrationOption, migrationFeeOption: ref.migrationFeeOption, migrationFee: { feePercentage: ref.migrationFeePercentage, creatorFeePercentage: ref.creatorMigrationFeePercentage } },
    liquidityDistribution: {
      partnerPermanentLockedLiquidityPercentage: ref.partnerPermanentLockedLiquidityPercentage, partnerLiquidityPercentage: ref.partnerLiquidityPercentage,
      creatorPermanentLockedLiquidityPercentage: ref.creatorPermanentLockedLiquidityPercentage, creatorLiquidityPercentage: ref.creatorLiquidityPercentage,
    },
    lockedVesting: { totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0, totalVestingDuration: 0, cliffDurationFromMigrationTime: 0 },
    activationType: ref.activationType, initialMarketCap: 30, migrationMarketCap: 400,
  });
  // Courbe exacte : pour k fois moins de tokens, le prix monte de k. Les montants en SOL ne bougent pas.
  c.sqrtStartPrice = scale(ref.sqrtStartPrice, supply, "price");
  c.migrationQuoteThreshold = ref.migrationQuoteThreshold;
  c.curve = ref.curve.filter((p) => n(p.sqrtPrice)).map((p) => ({ sqrtPrice: p.sqrtPrice.toString() === MAX_SQRT ? p.sqrtPrice : scale(p.sqrtPrice, supply, "price"), liquidity: scale(p.liquidity, supply, "liquidity") }));
  const units = new BN(supply).mul(new BN(1_000_000));
  c.tokenSupply = { preMigrationTokenSupply: units, postMigrationTokenSupply: units };
  if (Math.abs(cap(c.sqrtStartPrice, supply) / initial - 1) > 1e-6) bad("the starting market cap differs");
  if (n(c.poolFees.baseFee.cliffFeeNumerator) !== n(base.cliffFeeNumerator)) bad("the trading fee differs");
  if (fees(c) !== fees(ref)) bad(`the rules differ (${fees(c)} instead of ${fees(ref)})`);
  return { c, bps, initial, sol: quote / 1e9 };
}

const done = (() => { try { return JSON.parse(env.DBC_SUPPLY_CONFIGS || "{}"); } catch { return {}; } })();
const save = () => {
  const line = `DBC_SUPPLY_CONFIGS=${JSON.stringify(done)}`, old = readFileSync(envFile, "utf8").split("\n").filter((l) => !l.startsWith("DBC_SUPPLY_CONFIGS="));
  while (old.length && !old.at(-1).trim()) old.pop();
  writeFileSync(envFile, [...old, line, ""].join("\n"));
};

if (!env.DBC_CONFIG_KEY && opt("--tier") !== "low") console.log("Note: DBC_CONFIG_KEY is not in .env.local, the standard fee level is skipped.");
// Les nouvelles offres appartiennent toujours au wallet de la plateforme : c'est lui qui paie et qui encaisse les frais d'OM
const platform = env.PLATFORM_WALLET_SECRET ? Keypair.fromSecretKey(bs58.decode(env.PLATFORM_WALLET_SECRET)) : null;
if (platform) console.log(`New configs belong to the platform wallet ${platform.publicKey.toBase58()} (it pays, and receives OM's fees)`);
const plan = [];
for (const [tier, key] of tiers) {
  const ref = await client.state.getPoolConfig(new PublicKey(key));
  if (!ref) { console.error(`The current ${tier} config was not found on chain`); process.exit(1); }
  // Adresse publique et règles de la config copiée, pour vérifier que c'est bien la bonne
  console.log(`\nCurrent ${tier} config: ${key}\n  fee ${n(ref.poolFees.baseFee.cliffFeeNumerator) / 1e7}%, creator part ${ref.creatorTradingFeePercentage}%, token type ${ref.tokenType === 1 ? "Token-2022" : "SPL"}\n  OM fees of this config go to ${ref.feeClaimer.toBase58()}`);
  for (const s of supplies) {
    if (done[s]?.[tier]) { console.log(`${tier} ${s.toLocaleString("en-US")}: already created`); continue; }
    const p = copy(ref, s);
    plan.push({ tier, s, owner: platform?.publicKey ?? ref.feeClaimer, ...p });
    console.log(`${tier} ${s.toLocaleString("en-US")}: fee ${p.bps / 100}%, creator part ${ref.creatorTradingFeePercentage}%, start ${p.initial.toFixed(1)} SOL, graduation ${p.sol.toFixed(2)} SOL raised`);
  }
}
const size = (await connection.getAccountInfo(new PublicKey(tiers[0][1]))).data.length;
const cost = plan.length * (await connection.getMinimumBalanceForRentExemption(size) + 10_000) / 1e9;
console.log(`\n${plan.length} config(s) to create, about ${cost.toFixed(4)} SOL in total.`);
if (plan.length) {
  const owner = await connection.getBalance(plan[0].owner) / 1e9;
  if (owner < cost + 0.01) { console.log(`Platform wallet ${plan[0].owner.toBase58()} holds ${owner.toFixed(4)} SOL: send it at least ${(cost + 0.01 - owner).toFixed(3)} SOL first. Nothing was sent.`); process.exit(DRY ? 0 : 1); }
}
/** Répétition à blanc : la blockchain vérifie la config sans rien enregistrer ni dépenser. */
const make = async (p, payer) => {
  const cfg = Keypair.generate();
  const tx = await client.partner.buildCreateConfigTx(p.c, cfg.publicKey, payer, payer, new PublicKey(WSOL), payer);
  tx.feePayer = payer;
  return { cfg, tx };
};
for (const p of plan) {
  const { tx } = await make(p, p.owner);
  tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  const r = await connection.simulateTransaction(new VersionedTransaction(tx.compileMessage()), { sigVerify: false, replaceRecentBlockhash: true });
  if (r.value.err) { console.error(`STOP: Solana refuses the ${p.tier} config for ${p.s}: ${JSON.stringify(r.value.err)}`, (r.value.logs ?? []).filter((l) => /Error|error/.test(l)).join(" | ")); process.exit(1); }
}
if (plan.length) console.log("\nTested on Solana without sending: every config is accepted.");
if (DRY || !plan.length) process.exit(0);

if (!platform) { console.error("PLATFORM_WALLET_SECRET is required in .env.local"); process.exit(1); }
for (const p of plan) {
  const { cfg, tx } = await make(p, platform.publicKey);
  await sendAndConfirmTransaction(connection, tx, [platform, cfg]);
  (done[p.s] ??= {})[p.tier] = cfg.publicKey.toBase58();
  save();
  console.log(`created ${p.tier} ${p.s.toLocaleString("en-US")}: ${cfg.publicKey.toBase58()}`);
}
console.log("\nDone. DBC_SUPPLY_CONFIGS is in .env.local. Restart the site.");
