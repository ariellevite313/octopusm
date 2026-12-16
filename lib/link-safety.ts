/**
 * Vérificateur de liens d'Omero : dit si un lien est sûr, à ouvrir avec prudence, ou dangereux (bloqué, non cliquable),
 * avec des raisons claires. Partie sans réseau : utilisée dans le navigateur et sur le serveur.
 * Le serveur ajoute la liste noire des admins, la liste de Google (Safe Browsing) et la vraie destination des liens raccourcis
 * (voir lib/link-safety-server.ts).
 */
/** safe : site connu ; unknown : site inconnu sans signe d'arnaque ; warn : signes suspects ; block : dangereux */
export type LinkLevel = "safe" | "unknown" | "warn" | "block";
/** Raison en anglais (traduite à l'affichage) avec ses valeurs */
export type LinkReason = { t: string; v?: Record<string, string> };
export type LinkVerdict = { level: LinkLevel; host: string; reasons: LinkReason[] };

/** Sites connus et sûrs : ouverts sans avertissement */
const TRUSTED = [
  "omdot.fun", "omeroinu.com", "clawdtrust.com", "x.com", "twitter.com", "t.me", "telegram.org", "youtube.com", "youtu.be", "github.com",
  "phantom.app", "phantom.com", "solflare.com", "jup.ag", "raydium.io", "pump.fun", "meteora.ag", "solana.com", "solscan.io", "explorer.solana.com",
  "dexscreener.com", "birdeye.so", "coingecko.com", "coinmarketcap.com", "magiceden.io", "tensor.trade", "backpack.app", "backpack.exchange",
  "metamask.io", "binance.com", "coinbase.com", "circle.com", "arc.network", "google.com", "wikipedia.org", "instagram.com", "facebook.com",
  "tiktok.com", "linkedin.com", "medium.com", "substack.com", "discord.com", "discord.gg", "reddit.com", "giphy.com", "apple.com",
];

/** Marques souvent imitées par les arnaques, et leurs vrais domaines */
const BRANDS: Record<string, string[]> = {
  omdot: ["omdot.fun"], phantom: ["phantom.app", "phantom.com"], solflare: ["solflare.com"],
  jupiter: ["jup.ag"], raydium: ["raydium.io"], pumpfun: ["pump.fun"], meteora: ["meteora.ag"], metamask: ["metamask.io"],
  binance: ["binance.com", "binance.us"], coinbase: ["coinbase.com"], magiceden: ["magiceden.io"],
  dexscreener: ["dexscreener.com"], solscan: ["solscan.io"], clawdtrust: ["clawdtrust.com"],
};

const SHORTENERS = ["bit.ly", "t.ly", "tinyurl.com", "cutt.ly", "is.gd", "rebrand.ly", "shorturl.at", "ow.ly", "buff.ly", "rb.gy", "tiny.cc", "s.id", "v.gd", "goo.su", "linktr.ee"];
/** Extensions de domaine trompeuses (on croit voir un fichier) */
const FAKE_FILE_TLDS = ["zip", "mov"];
/** Extensions très utilisées par les arnaques */
const RISKY_TLDS = ["top", "click", "cfd", "sbs", "icu", "rest", "cyou", "buzz", "monster", "lol", "quest", "zone", "xin", "gq", "ml", "cf", "tk", "ga"];
/** Mots qui demandent la phrase secrète : jamais sur un vrai site */
const SECRET_WORDS = /(seed[-_ ]?phrase|recovery[-_ ]?phrase|secret[-_ ]?phrase|private[-_ ]?key|mnemonic|import[-_ ]?wallet|restore[-_ ]?wallet|validate[-_ ]?wallet|wallet[-_ ]?verif|verify[-_ ]?wallet|rectify|sync[-_ ]?wallet)/i;
const LURE_WORDS = /(claim|airdrop|drop[-_ ]?checker|free[-_ ]?mint|giveaway|bonus|reward|connect[-_ ]?wallet|walletconnect|whitelist|presale)/i;

/** Domaine enregistré (exemple.com depuis www.a.exemple.com ; garde les doubles extensions courantes) */
export function baseDomain(host: string) {
  const p = host.toLowerCase().replace(/\.$/, "").split(".");
  if (p.length <= 2) return p.join(".");
  const two = p.slice(-2).join(".");
  return /^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(two) ? p.slice(-3).join(".") : two;
}

const isTrusted = (host: string) => TRUSTED.some((d) => host === d || host.endsWith(`.${d}`));

/** Lettres qui imitent d'autres lettres : 0→o, 1→l, 3→e, 5→s, rn→m, vv→w… pour reconnaître « phant0m » */
function unconfuse(s: string) {
  return s.toLowerCase().replace(/0/g, "o").replace(/[1!|]/g, "l").replace(/3/g, "e").replace(/5/g, "s").replace(/4|@/g, "a").replace(/7/g, "t")
    .replace(/rn/g, "m").replace(/vv/g, "w").replace(/[-_.]/g, "");
}

function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Marque imitée par ce domaine, s'il n'est pas le vrai */
function imitates(host: string): string | null {
  const base = baseDomain(host);
  const label = base.split(".")[0];
  const flat = unconfuse(host.split(".").slice(0, -1).join(""));
  for (const [brand, real] of Object.entries(BRANDS)) {
    if (real.some((r) => host === r || host.endsWith(`.${r}`))) return null;
    if (flat.includes(brand) || (label.length >= 5 && distance(unconfuse(label), brand) <= (brand.length >= 7 ? 2 : 1))) return brand;
  }
  return null;
}

export function checkLink(raw: string): LinkVerdict {
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { return { level: "block", host: raw.slice(0, 60), reasons: [{ t: "This link is malformed." }] }; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" && u.protocol !== "http:") return { level: "block", host, reasons: [{ t: "This kind of link can run code in your browser." }] };
  if (isTrusted(host) && !u.username) return { level: "safe", host, reasons: [] };

  const block: LinkReason[] = [], warn: LinkReason[] = [];
  if (u.username || u.password || raw.includes("@") && /^https?:\/\/[^/]*@/i.test(raw)) block.push({ t: "The link hides its real address behind an @ sign." });
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) block.push({ t: "The site is hidden behind a raw number address instead of a name." });
  if (host.includes("xn--") || /[^\x00-\x7f]/.test(host)) block.push({ t: "The name uses look-alike letters from other alphabets to imitate a real site." });
  const brand = imitates(host);
  if (brand) block.push({ t: "This site imitates {brand} but is not its real address ({real}).", v: { brand: brand.charAt(0).toUpperCase() + brand.slice(1), real: BRANDS[brand].join(" / ") } });
  const tld = host.split(".").pop() ?? "";
  if (FAKE_FILE_TLDS.includes(tld)) block.push({ t: "The address ends in .{tld} to look like a file.", v: { tld } });
  if (SECRET_WORDS.test(host + u.pathname + u.search)) block.push({ t: "The page asks for a recovery phrase or a private key. No real site ever does." });
  if (u.port && !["80", "443"].includes(u.port)) warn.push({ t: "The link uses an unusual port." });
  if (SHORTENERS.some((d) => host === d || host.endsWith(`.${d}`))) warn.push({ t: "This is a short link: the real destination is hidden." });
  if (RISKY_TLDS.includes(tld)) warn.push({ t: "Sites ending in .{tld} are often used for scams.", v: { tld } });
  if (LURE_WORDS.test(host + u.pathname)) warn.push({ t: "The link promises a claim, an airdrop or a reward, a common trick to empty wallets." });
  if (host.split(".").length > 4) warn.push({ t: "The address has an unusual number of parts." });
  if (u.protocol === "http:") warn.push({ t: "The connection is not encrypted (http)." });
  if (block.length) return { level: "block", host, reasons: [...block, ...warn] };
  return { level: warn.length ? "warn" : "unknown", host, reasons: warn };
}
