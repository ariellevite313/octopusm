/**
 * GET /api/og/post/[id]?ref=CODE : carte de partage d'un post du fil (945 × 1074, comme les cartes des plateformes d'échange).
 * Cadre clair, carte sombre : photo, nom, date, texte du post entre guillemets.
 * Si le post parle d'un token (sac partagé, adresse du token, $WARREN) : encadré du gain de l'auteur sur ce token
 * (investi, entrée moyenne, capitalisation actuelle), sinon le prix du token. Bas : logo OMdotfun et code de parrainage.
 */
import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/social/posts";
import { limited } from "@/lib/limit";
import { ogFonts } from "@/lib/og/brand";
import { localImage, money, remoteImage } from "@/lib/og/pnl-card";
import { getTokenCard, getTradeCard } from "@/lib/trade-card";
import { WARREN_MINT } from "@/lib/warren";

const W = 945, H = 1074, UP = "#22c55e", DOWN = "#ff5d4d";

type Box = { logo: string | null; title: string; big: string; color: string; pct: string | null; up: boolean; cells: { label: string; value: string }[] };

function mintOf(p: { bag_mint?: string | null; body?: string | null }): string | null {
  if (p.bag_mint) return p.bag_mint;
  const body = String(p.body ?? "");
  const addr = body.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/);
  if (addr) return addr[0];
  if (/\$warren\b/i.test(body)) return WARREN_MINT;
  return null;
}

const priceStr = (n: number) => n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${n.toPrecision(3)}`;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "og-post", 30); if (lim) return lim; }
  const { id } = await params;
  const url = new URL(req.url);
  const ref = (url.searchParams.get("ref") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24);

  let name = "OMdotfun", text = "", avatarUrl: string | null = null, dateMs = Date.now(), box: Box | null = null, image: string | null = null;
  let wantBox = false;
  try {
    if (UUID_RE.test(id)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = createAdminClient() as any;
      const { data: p } = await db.from("posts").select("body, images, author, hidden, created_at, bag_mint").eq("id", id).maybeSingle();
      if (p && !p.hidden) {
        text = String(p.body ?? "").trim().slice(0, 320);
        dateMs = Date.parse(p.created_at) || dateMs;
        image = p.images?.[0] ?? null;
        const { data: w } = await db.from("wallets").select("username, display_name, avatar_src").eq("address", p.author).maybeSingle();
        name = w?.username ?? w?.display_name ?? `${String(p.author).slice(0, 4)}…${String(p.author).slice(-4)}`;
        avatarUrl = w?.avatar_src ?? null;
        const mint = mintOf(p);
        wantBox = !!mint;
        if (mint) {
          const trade = await getTradeCard(p.author, mint).catch(() => null);
          if (trade && trade.bought > 0) {
            const boughtTok = trade.trades.filter((t) => t.side === "buy").reduce((s, t) => s + t.tokens, 0);
            const avg = boughtTok > 0 && trade.mcap && trade.price ? (trade.bought / boughtTok) * (trade.mcap / trade.price) : null;
            const up = trade.pnl >= 0;
            box = {
              logo: trade.logo, title: trade.symbol, up, color: up ? UP : DOWN,
              big: `${up ? "+" : "-"}${money(Math.abs(trade.pnl))}`, pct: `${Math.abs(trade.pct).toFixed(2)}%`,
              cells: [{ label: "Invested", value: money(trade.bought) }, ...(avg ? [{ label: "Avg. entry", value: money(avg) }] : []), ...(trade.mcap ? [{ label: "Current", value: money(trade.mcap) }] : [])],
            };
          } else {
            const t = await getTokenCard(mint).catch(() => null);
            if (t && t.price) {
              const up = (t.pct ?? 0) >= 0;
              box = {
                logo: t.logo, title: t.name ?? t.symbol, up, color: "#ffffff", big: priceStr(t.price), pct: t.pct != null ? `${Math.abs(t.pct).toFixed(2)}%` : null,
                cells: [{ label: "Symbol", value: `$${t.symbol}` }, ...(t.mcap ? [{ label: "Market cap", value: money(t.mcap) }] : []), { label: "Network", value: t.chain === "solana" ? "Solana" : t.chain }],
              };
            }
          }
        }
      }
    }
  } catch { /* carte générique */ }

  const [fonts, logo, avatar, tokenLogo, pic] = await Promise.all([
    ogFonts(), localImage("omdot-icon.png"), remoteImage(avatarUrl, url.origin), remoteImage(box?.logo ?? null, url.origin),
    box ? Promise.resolve(null) : remoteImage(image, url.origin),
  ]);
  // Carte incomplète (cadre du token, photo ou image pas encore reçus) : pas de cache, le navigateur redemande
  const ready = (!wantBox || (!!box && (!box.logo || !!tokenLogo))) && (!avatarUrl || !!avatar) && (!image || !!box || !!pic);
  const date = new Date(dateMs).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const long = text.length > 170;

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", background: "#f2f2f4", padding: 12, fontFamily: "Inter" }}>
        {/* Carte sombre */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, background: "#07070b", borderRadius: 30, padding: "26px 24px 22px", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              {avatar
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={avatar} width={124} height={124} style={{ borderRadius: 62, objectFit: "cover" }} alt="" />
                : <div style={{ width: 124, height: 124, borderRadius: 62, background: "#24242c" }} />}
              <div style={{ display: "flex", marginLeft: 34, fontSize: 44, fontWeight: 700, maxWidth: 440 }}>{name}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", paddingTop: 34 }}>
              <div style={{ display: "flex", fontSize: 30, color: "#6b6b78" }}>{date}</div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logo && <img src={logo} width={40} height={40} style={{ marginTop: 18, objectFit: "contain", opacity: 0.55 }} alt="" />}
            </div>
          </div>

          {/* Texte du post */}
          <div style={{ display: "flex", marginTop: 40, paddingLeft: 82, paddingRight: 24, position: "relative", flexGrow: box || pic ? 0 : 1, flexShrink: 0 }}>
            <div style={{ display: "flex", position: "absolute", left: 76, top: -6, fontSize: 70, fontWeight: 800, color: "#55555f", lineHeight: 1 }}>“</div>
            <div style={{ display: "flex", marginLeft: 60, fontSize: long ? 30 : 36, lineHeight: 1.45, whiteSpace: "pre-wrap", maxHeight: box || pic ? 290 : 600, overflow: "hidden" }}>{text || "OMdotfun"}</div>
          </div>

          <div style={{ display: "flex", flex: 1 }} />

          {/* Encadré du token */}
          {box && (
            <div style={{ display: "flex", flexDirection: "column", border: "2px solid #2a2a33", borderRadius: 28, background: "#101016" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "30px 20px 26px" }}>
                <div style={{ display: "flex", alignItems: "center", fontSize: 38, fontWeight: 700 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {tokenLogo && <img src={tokenLogo} width={52} height={52} style={{ borderRadius: 26, marginRight: 16, objectFit: "cover" }} alt="" />}
                  {box.title}
                </div>
                <div style={{ display: "flex", width: 330, marginTop: 12, borderTop: "3px dashed #3a3a44" }} />
                <div style={{ display: "flex", alignItems: "center", marginTop: 12 }}>
                  <div style={{ display: "flex", fontSize: 76, fontWeight: 800, color: box.color, letterSpacing: -1 }}>{box.big}</div>
                  {box.pct && (
                    <div style={{ display: "flex", alignItems: "center", marginLeft: 24, fontSize: 36, fontWeight: 700 }}>
                      <span style={{ color: "#55555f" }}>(</span>
                      <span style={{ color: box.up ? UP : DOWN, fontSize: 24, margin: "0 8px" }}>{box.up ? "▲" : "▼"}</span>
                      {box.pct}
                      <span style={{ color: "#55555f", marginLeft: 4 }}>)</span>
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", borderTop: "2px solid #2a2a33" }}>
                {box.cells.map((c, i) => (
                  <div key={c.label} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", padding: "24px 8px 26px", borderLeft: i ? "2px solid #2a2a33" : "none" }}>
                    <div style={{ display: "flex", fontSize: 30, color: "#8a8a96" }}>{c.label}</div>
                    <div style={{ display: "flex", fontSize: 34, fontWeight: 700, marginTop: 8 }}>{c.value}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Sans token : la première image du post */}
          {!box && pic && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pic} width={873} height={360} style={{ borderRadius: 24, objectFit: "cover" }} alt="" />
          )}
        </div>

        {/* Bas : marque et code de parrainage */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 150, padding: "0 22px 0 18px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo && <img src={logo} width={78} height={78} style={{ objectFit: "contain", marginRight: 14 }} alt="" />}
            <div style={{ display: "flex", fontSize: 76, fontWeight: 800, color: "#07070b", letterSpacing: -3 }}>omdotfun</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: 30, color: "#8a8a96" }}>{ref ? "Join OM with code" : "Predict, trade, launch"}</div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, color: "#07070b", marginTop: 4 }}>{ref || "omdot.fun"}</div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts, headers: { "Cache-Control": ready ? "public, max-age=120, s-maxage=120" : "no-store", "X-Card-Ready": ready ? "1" : "0" } },
  );
}
