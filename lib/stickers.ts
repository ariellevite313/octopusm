/** Stickers OM (Omero), servis par le site : un lot séparé des GIF et stickers de GIPHY. */
export type OmSticker = { id: string; url: string; tags: string };
const LIST: [string, string][] = [
  ["hero", "hero fly moon pump super"], ["chill", "chill christmas relax noel"], ["work", "work laptop trading code"],
  ["delivery", "delivery box package gift"], ["buy-sell", "buy sell green red trade"], ["tired", "tired sleep battery low"],
  ["choose", "choose food dinner"], ["cheers", "cheers celebrate champagne win"], ["full", "full lazy fries"],
  ["cry", "cry sad tears rekt"], ["eat", "eat burger lunch hungry"], ["idea", "idea point note alpha"],
  ["burger", "burger fat funny"], ["chef", "chef cook kitchen"], ["grill", "grill cook steak"],
  ["family", "family friends love"], ["squad", "squad team friends gang"], ["rich", "rich money dollars gains"],
  ["sad", "sad cry tears dump"], ["hello", "hello hi bye wave"],
  ["wave", "wave hello hi bye window"], ["strong", "strong muscle power gm"], ["boss", "boss rich chart pump gains"],
  ["think", "think hmm wonder"], ["jump", "jump happy yay pump"], ["dance", "dance happy party"],
  ["hmm", "hmm think secret"], ["kick", "kick fight ninja"], ["gym", "gym muscle strong"],
  ["flex", "flex muscle strong"], ["calm", "calm chill sunset"], ["spider", "spider scary funny"],
];
export const OM_STICKERS: OmSticker[] = LIST.map(([id, tags]) => ({ id, url: `/stickers/omero/${id}.webp`, tags }));
/** GIF OM : les mêmes images Omero, animées (saut, balancement, tremblement, zoom), en WebP animé */
export const OM_GIFS: OmSticker[] = LIST.map(([id, tags]) => ({ id: `a-${id}`, url: `/stickers/omero/a-${id}.webp`, tags }));
export const OM_STICKER_RE = /^\/stickers\/omero\/[a-z0-9-]{2,30}\.webp$/;
