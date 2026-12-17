/**
 * Vérification complète d'un lien, sur le serveur :
 * 1. les règles d'Omero (lib/link-safety) ;
 * 2. la liste noire des admins (table blocked_domains) ;
 * 3. la liste de Google des sites d'arnaque et de virus (Safe Browsing), si GOOGLE_SAFE_BROWSING_KEY est réglée ;
 * 4. un lien raccourci est suivi jusqu'à sa vraie destination, qui est vérifiée à son tour.
 * Résultat gardé 1 h.
 */
import { createAdminClient } from "@/lib/supabase/server";
import { baseDomain, checkLink, type LinkReason, type LinkVerdict } from "@/lib/link-safety";
import { pinnedFetch, safeUrl } from "@/lib/link-preview";

const cache = new Map<string, { at: number; v: LinkVerdict }>();
const TTL = 3_600_000;
let blocked: { at: number; map: Map<string, string | null> } | null = null;

async function blocklist(): Promise<Map<string, string | null>> {
  if (blocked && Date.now() - blocked.at < 120_000) return blocked.map;
  const map = new Map<string, string | null>();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createAdminClient() as any).from("blocked_domains").select("domain, reason").limit(5000);
    for (const r of (data ?? []) as { domain: string; reason: string | null }[]) map.set(r.domain.toLowerCase(), r.reason);
  } catch { /* table absente avant la migration */ }
  blocked = { at: Date.now(), map };
  return map;
}

async function googleSays(url: string): Promise<LinkReason | null> {
  const key = process.env.GOOGLE_SAFE_BROWSING_KEY;
  if (!key) return null;
  try {
    const r = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`, {
      method: "POST", signal: AbortSignal.timeout(3000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: { clientId: "omdotfun", clientVersion: "1.0" },
        threatInfo: { threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"], platformTypes: ["ANY_PLATFORM"], threatEntryTypes: ["URL"], threatEntries: [{ url }] },
      }),
    });
    const j = (await r.json().catch(() => ({}))) as { matches?: { threatType: string }[] };
    const t = j.matches?.[0]?.threatType;
    if (!t) return null;
    return t === "SOCIAL_ENGINEERING" ? { t: "Google lists this site as a phishing scam." } : { t: "Google lists this site as dangerous (malware)." };
  } catch { return null; }
}

/** Vraie destination d'un lien raccourci (3 redirections au plus, jamais vers une adresse interne) */
async function destination(url: string): Promise<string | null> {
  let u = await safeUrl(url);
  for (let hop = 0; u && hop < 4; hop++) {
    const r = await pinnedFetch(u, { timeoutMs: 3000 }).catch(() => null);
    await r?.body?.cancel().catch(() => {});
    if (!r || r.status < 300 || r.status >= 400) return u.toString();
    const loc = r.headers.get("location");
    if (!loc) return u.toString();
    u = await safeUrl(new URL(loc, u).toString());
  }
  return u?.toString() ?? null;
}

export async function checkLinkDeep(raw: string, depth = 0): Promise<LinkVerdict> {
  const hit = cache.get(raw);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  let v = checkLink(raw);
  if (v.level !== "block") {
    const list = await blocklist();
    const dom = list.has(v.host) ? v.host : list.has(baseDomain(v.host)) ? baseDomain(v.host) : null;
    if (dom) v = { level: "block", host: v.host, reasons: [list.get(dom) ? { t: "OMdot moderators blocked this site: {why}", v: { why: list.get(dom)! } } : { t: "OMdot moderators blocked this site after reports of scams." }] };
  }
  if (v.level !== "block" && v.level !== "safe") {
    const g = await googleSays(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    if (g) v = { level: "block", host: v.host, reasons: [g, ...v.reasons] };
  }
  // Lien raccourci : on regarde où il mène vraiment
  if (v.level === "warn" && depth === 0 && v.reasons.some((r) => r.t.startsWith("This is a short link"))) {
    const dest = await destination(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    if (!dest) v = { level: "block", host: v.host, reasons: [{ t: "This short link leads to a hidden or internal address." }] };
    else {
      const d = await checkLinkDeep(dest, 1);
      if (d.level === "block") v = { level: "block", host: v.host, reasons: [{ t: "This short link leads to {host}.", v: { host: d.host } }, ...d.reasons] };
      else v = { ...v, reasons: [...v.reasons.filter((r) => !r.t.startsWith("This is a short link")), { t: "This short link leads to {host}.", v: { host: d.host } }, ...d.reasons] };
    }
  }
  if (cache.size > 2000) cache.delete(cache.keys().next().value as string);
  cache.set(raw, { at: Date.now(), v });
  return v;
}

/** Premier lien dangereux d'un texte (pour refuser une publication), ou null */
export async function dangerousLinkIn(text: string): Promise<LinkVerdict | null> {
  const { LINK_RE } = await import("@/lib/links");
  const links = [...new Set(text.match(LINK_RE) ?? [])].slice(0, 10);
  for (const l of links) {
    const v = await checkLinkDeep(l);
    if (v.level === "block") return v;
  }
  return null;
}
