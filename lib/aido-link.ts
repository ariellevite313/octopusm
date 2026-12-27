/** Lien entre un compte Aido (wallet Arc) et un compte OM : message signé par le wallet Aido, envoyé depuis la session OM. */
export const AIDO_URL = "https://aidocircle.com";
/** Contrat « Communauté » d'Aido sur Arc : profileOf(adresse) donne le pseudo (lien public aidocircle.com/@pseudo). */
export const AIDO_SOCIAL = "0x84be0d0E9fBEC2571421a5486Ba535F812bc90b8";
export const aidoProfileUrl = (handle: string | null) => (handle ? `${AIDO_URL}/@${encodeURIComponent(handle)}` : AIDO_URL);
const MAX_AGE_MS = 10 * 60_000;

export function aidoLinkMessage(omWallet: string, aidoAddress: string, issuedAt: string): string {
  return `Link my Aido account to OMdotfun\nOM: ${omWallet}\nAido: ${aidoAddress.toLowerCase()}\nIssued: ${issuedAt}`;
}

/** Relit le message : il doit nommer ce compte OM et ce wallet Aido, et dater de moins de 10 minutes. */
export function parseAidoMessage(msg: string, omWallet: string, now = Date.now()): { aido: string } | { error: string } {
  const m = msg.match(/^Link my Aido account to OMdotfun\nOM: (\S+)\nAido: (0x[0-9a-f]{40})\nIssued: (\S+)$/);
  if (!m) return { error: "Invalid message" };
  const sameOm = /^0x/i.test(omWallet) ? m[1].toLowerCase() === omWallet.toLowerCase() : m[1] === omWallet;
  if (!sameOm) return { error: "This message is for another OM account" };
  const t = Date.parse(m[3]);
  if (!Number.isFinite(t) || t > now + 60_000 || now - t > MAX_AGE_MS) return { error: "The signature expired, sign again" };
  return { aido: m[2] };
}

/** Code de liaison : 8 caractères sans ceux qui se ressemblent (0/O, 1/I/L), affiché « XXXX-XXXX ». */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_MINUTES = 10;
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export function cleanCode(v: unknown): string | null {
  const c = typeof v === "string" ? v.toUpperCase().replace(/[\s-]/g, "") : "";
  return c.length === 8 && [...c].every((x) => CODE_ALPHABET.includes(x)) ? c : null;
}
/** Ouvre Aido directement sur la demande de liaison. */
export const aidoLinkUrl = (code: string) => `${AIDO_URL}/?om=${code}`;
