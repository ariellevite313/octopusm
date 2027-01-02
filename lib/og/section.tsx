/* eslint-disable @next/next/no-img-element */
/**
 * Images d'aperçu des liens par section d'OM (hackathon, ambassadeurs, NFT, prédictions, Terminal…), 1200×630.
 * Même style que l'image d'accueil (fond sombre, lueur orange, titre sur 3 lignes) et, à droite, une petite
 * représentation de la section (graphique, carte de marché, grille de NFT…) pour qu'on voie de quoi il s'agit.
 */
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };
const ORANGE = "#ff7a1a", GREEN = "#22c55e", RED = "#ef4444", CARD = "#17161a", LINE = "rgba(255,255,255,0.1)", MUTED = "rgba(255,255,255,0.55)";

export type Section =
  | "terminal" | "prediction" | "launchpad" | "nft" | "hackathon" | "ambassadors" | "feed" | "agents" | "developers"
  | "leaderboard" | "communities" | "discover" | "janus" | "live" | "drc20" | "updown";

const TEXT: Record<Section, { tag: string; lines: [string, string, string] }> = {
  terminal: { tag: "Terminal", lines: ["Charts.", "Swaps.", "Fast."] },
  prediction: { tag: "Predictions", lines: ["Predict", "real-world", "events."] },
  launchpad: { tag: "Launchpad", lines: ["Launch", "your token", "in minutes."] },
  nft: { tag: "NFT", lines: ["Create.", "Collect.", "Trade NFTs."] },
  hackathon: { tag: "Hackathon", lines: ["Build.", "Graduate.", "Earn."] },
  ambassadors: { tag: "Ambassadors", lines: ["Represent", "OMdotfun.", "Up to 50%."] },
  feed: { tag: "Feed", lines: ["Post.", "Share bags.", "Earn."] },
  agents: { tag: "AI agents", lines: ["Your AI", "trades", "for you."] },
  developers: { tag: "Developers", lines: ["Build", "on OM.", "Get paid."] },
  leaderboard: { tag: "Leaderboard", lines: ["Top", "traders", "on OM."] },
  communities: { tag: "Communities", lines: ["Join", "your", "people."] },
  discover: { tag: "Discover", lines: ["Apps", "built for", "OMdotfun."] },
  janus: { tag: "Janus", lines: ["Your", "trading", "agent."] },
  live: { tag: "Live", lines: ["Go live.", "Trade", "together."] },
  drc20: { tag: "DRC-20", lines: ["Tokens", "on", "Dogecoin."] },
  updown: { tag: "Up or Down", lines: ["Up", "or down?", "Predict it."] },
};

async function dataUrl(file: string, mime = "image/png"): Promise<string | null> {
  try { return `data:${mime};base64,${(await readFile(path.join(process.cwd(), "public", file))).toString("base64")}`; } catch { return null; }
}
async function fonts() {
  const dir = path.join(process.cwd(), "assets", "fonts");
  try {
    const [r, b, eb] = await Promise.all(["Inter-Regular.otf", "Inter-Bold.otf", "Inter-ExtraBold.otf"].map((f) => readFile(path.join(dir, f))));
    return [
      { name: "Inter", data: r, weight: 400 as const, style: "normal" as const },
      { name: "Inter", data: b, weight: 700 as const, style: "normal" as const },
      { name: "Inter", data: eb, weight: 800 as const, style: "normal" as const },
    ];
  } catch { return undefined; }
}

const Card = ({ children, w = 470, pad = 26, style = {} }: { children: React.ReactNode; w?: number; pad?: number; style?: React.CSSProperties }) => (
  <div style={{ display: "flex", flexDirection: "column", width: w, background: CARD, border: `1px solid ${LINE}`, borderRadius: 32, padding: pad, boxShadow: "0 30px 80px rgba(0,0,0,0.5)", ...style }}>{children}</div>
);
const Row = ({ children, style = {} }: { children: React.ReactNode; style?: React.CSSProperties }) => <div style={{ display: "flex", alignItems: "center", ...style }}>{children}</div>;
const Pill = ({ text, bg, color }: { text: string; bg: string; color: string }) => <div style={{ display: "flex", padding: "8px 18px", borderRadius: 999, background: bg, color, fontSize: 22, fontWeight: 800 }}>{text}</div>;
const Btn = ({ text, dark }: { text: string; dark?: boolean }) => (
  <div style={{ display: "flex", flex: 1, height: 64, alignItems: "center", justifyContent: "center", borderRadius: 999, background: dark ? "#000" : "#fff", color: dark ? "#fff" : "#000", border: dark ? `2px solid ${LINE}` : "none", fontSize: 26, fontWeight: 800 }}>{text}</div>
);
const Lines = ({ n, w = [100, 80, 60] }: { n: number; w?: number[] }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
    {Array.from({ length: n }).map((_, i) => <div key={i} style={{ display: "flex", height: 14, width: `${w[i % w.length]}%`, borderRadius: 8, background: "rgba(255,255,255,0.14)" }} />)}
  </div>
);

/** Bougies (vertes et rouges) pour le Terminal */
const CANDLES: [number, number, number, number][] = [[60, 40, 70, 30], [40, 55, 62, 34], [55, 48, 60, 40], [48, 70, 76, 44], [70, 62, 80, 56], [62, 90, 98, 58], [90, 84, 100, 78], [84, 112, 120, 80], [112, 104, 118, 96], [104, 140, 150, 100]];
function Candles({ h = 230, scale = 1.4 }: { h?: number; scale?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", height: h, gap: 14, position: "relative" }}>
      {CANDLES.map(([o, c, hi, lo], i) => {
        const up = c >= o, top = Math.max(o, c), bot = Math.min(o, c);
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "relative", width: 26, height: h }}>
            <div style={{ position: "absolute", bottom: lo * scale, width: 3, height: (hi - lo) * scale, background: up ? GREEN : RED, display: "flex" }} />
            <div style={{ position: "absolute", bottom: bot * scale, width: 26, height: Math.max(6, (top - bot) * scale), borderRadius: 4, background: up ? GREEN : RED, display: "flex" }} />
          </div>
        );
      })}
    </div>
  );
}

async function art(s: Section): Promise<React.ReactNode> {
  switch (s) {
    case "terminal": {
      const coin = await dataUrl("omero-coin-3d.png");
      return (
        <Card>
          <Row style={{ gap: 14 }}>
            {coin && <img src={coin} width={56} height={56} style={{ borderRadius: 56 }} alt="" />}
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 28, fontWeight: 800 }}>$OMERO</span><span style={{ fontSize: 20, color: MUTED }}>MC $1.2M</span></div>
            <div style={{ display: "flex", marginLeft: "auto" }}><Pill text="+48.2%" bg="rgba(34,197,94,0.15)" color={GREEN} /></div>
          </Row>
          <div style={{ display: "flex", marginTop: 26, marginBottom: 26 }}><Candles /></div>
          <Row style={{ gap: 14 }}><Btn text="Buy" /><Btn text="Sell" dark /></Row>
        </Card>
      );
    }
    case "prediction":
    case "updown": {
      const up = s === "updown";
      return (
        <Card>
          <Row style={{ gap: 12 }}><Pill text={up ? "5 MIN" : "LIVE"} bg="rgba(255,122,26,0.15)" color={ORANGE} /><span style={{ fontSize: 20, color: MUTED }}>{up ? "Ends in 03:41" : "$84K volume"}</span></Row>
          <span style={{ display: "flex", fontSize: 36, fontWeight: 800, marginTop: 22, lineHeight: 1.15 }}>{up ? "SOL price: up or down?" : "Will BTC hit $150K this year?"}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 28 }}>
            {[[up ? "Up" : "Yes", 64, GREEN], [up ? "Down" : "No", 36, RED]].map(([k, v, c]) => (
              <div key={k as string} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <Row><span style={{ fontSize: 24, fontWeight: 700 }}>{k}</span><span style={{ marginLeft: "auto", fontSize: 24, fontWeight: 800, color: c as string }}>{v}%</span></Row>
                <div style={{ display: "flex", height: 16, borderRadius: 10, background: "rgba(255,255,255,0.08)" }}><div style={{ display: "flex", width: `${v}%`, borderRadius: 10, background: c as string }} /></div>
              </div>
            ))}
          </div>
          <Row style={{ gap: 14, marginTop: 30 }}><Btn text={up ? "Up" : "Yes"} /><Btn text={up ? "Down" : "No"} dark /></Row>
        </Card>
      );
    }
    case "launchpad": {
      const coin = await dataUrl("omero-coin-3d.png");
      return (
        <Card>
          <Row style={{ gap: 18 }}>
            {coin && <img src={coin} width={96} height={96} style={{ borderRadius: 96 }} alt="" />}
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 34, fontWeight: 800 }}>Omero Inu</span><span style={{ fontSize: 24, color: MUTED }}>$OMERO · Solana</span></div>
          </Row>
          <Row style={{ marginTop: 34 }}><span style={{ fontSize: 22, color: MUTED }}>Bonding curve</span><span style={{ marginLeft: "auto", fontSize: 24, fontWeight: 800, color: ORANGE }}>78%</span></Row>
          <div style={{ display: "flex", height: 20, borderRadius: 12, background: "rgba(255,255,255,0.08)", marginTop: 12 }}><div style={{ display: "flex", width: "78%", borderRadius: 12, background: `linear-gradient(90deg, #ffb066, ${ORANGE})` }} /></div>
          <Row style={{ gap: 14, marginTop: 30 }}>
            {[["MC", "$62K"], ["Holders", "1,284"], ["24h", "+212%"]].map(([k, v]) => (
              <div key={k} style={{ display: "flex", flexDirection: "column", flex: 1, padding: 16, borderRadius: 20, background: "rgba(255,255,255,0.05)" }}><span style={{ fontSize: 18, color: MUTED }}>{k}</span><span style={{ fontSize: 26, fontWeight: 800, color: k === "24h" ? GREEN : "#fff" }}>{v}</span></div>
            ))}
          </Row>
          <Row style={{ marginTop: 26 }}><Btn text="Launch a token" /></Row>
        </Card>
      );
    }
    case "nft": {
      const img = await dataUrl("nft/omero-demo.png");
      const bgs = ["#FFD9B0", "#BFDBFE", "#FDE68A", "#C4B5FD"];
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, width: 480 }}>
          {bgs.map((b, i) => (
            <div key={b} style={{ display: "flex", flexDirection: "column", width: 230, borderRadius: 26, overflow: "hidden", background: CARD, border: `1px solid ${LINE}` }}>
              <div style={{ display: "flex", height: 170, background: b, alignItems: "flex-end", justifyContent: "center" }}>{img && <img src={img} height={150} alt="" />}</div>
              <div style={{ display: "flex", flexDirection: "column", padding: "12px 16px" }}><span style={{ fontSize: 22, fontWeight: 800 }}>Omero #{[412, 7731, 95, 2208][i]}</span><span style={{ fontSize: 20, color: MUTED }}>{["1.00", "1.02", "1.10", "1.12"][i]} SOL</span></div>
            </div>
          ))}
        </div>
      );
    }
    case "hackathon":
      return (
        <Card>
          <Row style={{ gap: 12 }}><Pill text="ALWAYS OPEN" bg="rgba(255,122,26,0.15)" color={ORANGE} /><span style={{ fontSize: 20, color: MUTED }}>No limit</span></Row>
          <span style={{ display: "flex", fontSize: 92, fontWeight: 800, marginTop: 16, color: ORANGE }}>50%</span>
          <span style={{ display: "flex", fontSize: 24, color: MUTED }}>of the fees, back to the project</span>
          <div style={{ display: "flex", marginTop: 24, padding: 20, borderRadius: 20, background: "#0d0c10", fontFamily: "monospace", fontSize: 22, flexDirection: "column", gap: 8 }}>
            <span style={{ color: "#c084fc" }}>{"const project = await build({"}</span>
            <span style={{ color: "#fff", marginLeft: 28 }}>{"team: 4, chain: \"solana\","}</span>
            <span style={{ color: "#c084fc" }}>{"});"}</span>
            <span style={{ color: GREEN }}>{"// shipped on omdot.fun"}</span>
          </div>
          <Row style={{ marginTop: 24 }}><Btn text="Apply now" /></Row>
        </Card>
      );
    case "ambassadors": {
      const badge = await dataUrl("badges/omero-orange.png");
      return (
        <Card>
          <Row style={{ gap: 18 }}>
            {badge && <img src={badge} width={110} height={110} alt="" />}
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 36, fontWeight: 800 }}>Ambassador</span><span style={{ fontSize: 22, color: MUTED }}>5 new ambassadors</span></div>
          </Row>
          <Row style={{ gap: 14, marginTop: 30 }}>
            {[["Fee share", "20%"], ["Referrals", "128"], ["Earned", "$2.4K"]].map(([k, v]) => (
              <div key={k} style={{ display: "flex", flexDirection: "column", flex: 1, padding: 16, borderRadius: 20, background: "rgba(255,255,255,0.05)" }}><span style={{ fontSize: 18, color: MUTED }}>{k}</span><span style={{ fontSize: 30, fontWeight: 800, color: k === "Fee share" ? ORANGE : "#fff" }}>{v}</span></div>
            ))}
          </Row>
          <Row style={{ marginTop: 28, gap: -12 }}>
            {["#FFD9B0", "#BFDBFE", "#FDE68A", "#C4B5FD", "#BBF7D0", "#FECACA"].map((c, i) => <div key={c} style={{ display: "flex", width: 54, height: 54, borderRadius: 54, background: c, border: `4px solid ${CARD}`, marginLeft: i ? -14 : 0 }} />)}
            <span style={{ fontSize: 22, color: MUTED, marginLeft: 16 }}>+ your community</span>
          </Row>
          <Row style={{ marginTop: 28 }}><Btn text="Become an ambassador" /></Row>
        </Card>
      );
    }
    case "feed":
    case "communities": {
      const coin = await dataUrl("omero-coin-3d.png");
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {[0, 1].map((i) => (
            <Card key={i} pad={22}>
              <Row style={{ gap: 14 }}>
                <div style={{ display: "flex", width: 54, height: 54, borderRadius: 54, background: i ? "#BFDBFE" : "#FFD9B0" }} />
                <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 24, fontWeight: 800 }}>{i ? "degen.sol" : "cyrdoge"}</span><span style={{ fontSize: 18, color: MUTED }}>{s === "communities" ? "Omero Army · 12.4K members" : "2m"}</span></div>
              </Row>
              <div style={{ display: "flex", marginTop: 16, width: "100%" }}><Lines n={2} w={[95, 70]} /></div>
              {!i && (
                <Row style={{ gap: 14, marginTop: 16, padding: 14, borderRadius: 20, background: "rgba(255,255,255,0.05)" }}>
                  {coin && <img src={coin} width={44} height={44} style={{ borderRadius: 44 }} alt="" />}
                  <span style={{ fontSize: 22, fontWeight: 800 }}>$OMERO</span>
                  <span style={{ marginLeft: "auto", fontSize: 22, fontWeight: 800, color: GREEN }}>+126%</span>
                </Row>
              )}
              <Row style={{ gap: 30, marginTop: 16, fontSize: 20, color: MUTED }}><span>{i ? "96 likes" : "248 likes"}</span><span>{i ? "8 reposts" : "32 reposts"}</span><span>{i ? "5 replies" : "18 replies"}</span></Row>
            </Card>
          ))}
        </div>
      );
    }
    case "agents": {
      const [cl, gpt, grok] = await Promise.all([dataUrl("agents/claude.png"), dataUrl("agents/chatgpt.png"), dataUrl("agents/grok.png")]);
      return (
        <Card>
          <Row style={{ gap: 12 }}>{[cl, gpt, grok].map((l, i) => l && <img key={i} src={l} width={56} height={56} style={{ borderRadius: 16 }} alt="" />)}</Row>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 24 }}>
            <div style={{ display: "flex", alignSelf: "flex-end", maxWidth: 360, padding: "14px 20px", borderRadius: 24, background: "#fff", color: "#000", fontSize: 24, fontWeight: 700 }}>Buy 0.5 SOL of $OMERO</div>
            <div style={{ display: "flex", maxWidth: 380, padding: "14px 20px", borderRadius: 24, background: "rgba(255,255,255,0.08)", fontSize: 24 }}>Done. Bought 1.2M $OMERO. Take profit set at 2x.</div>
            <div style={{ display: "flex", alignSelf: "flex-end", maxWidth: 360, padding: "14px 20px", borderRadius: 24, background: "#fff", color: "#000", fontSize: 24, fontWeight: 700 }}>Post it on my feed</div>
          </div>
          <Row style={{ marginTop: 24 }}><Pill text="MCP connected" bg="rgba(34,197,94,0.15)" color={GREEN} /></Row>
        </Card>
      );
    }
    case "developers":
      return (
        <Card pad={0} style={{ overflow: "hidden" }}>
          <Row style={{ gap: 10, padding: "18px 22px", borderBottom: `1px solid ${LINE}` }}>
            {["#ff5f57", "#febc2e", "#28c840"].map((c) => <div key={c} style={{ display: "flex", width: 16, height: 16, borderRadius: 16, background: c }} />)}
            <span style={{ fontSize: 20, color: MUTED, marginLeft: 12 }}>api.omdot.fun</span>
          </Row>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 26, fontFamily: "monospace", fontSize: 23 }}>
            <span style={{ color: GREEN }}>POST /api/v1/swap/tx</span>
            <span style={{ color: MUTED }}>x-om-key: om_live_••••••</span>
            <span style={{ color: "#fff" }}>{"{"}</span>
            <span style={{ color: "#c084fc", marginLeft: 24 }}>{"\"input\": \"SOL\","}</span>
            <span style={{ color: "#c084fc", marginLeft: 24 }}>{"\"output\": \"$OMERO\","}</span>
            <span style={{ color: "#c084fc", marginLeft: 24 }}>{"\"amount\": 0.5"}</span>
            <span style={{ color: "#fff" }}>{"}"}</span>
            <span style={{ color: ORANGE }}>{"→ your app earns 40% of the fee"}</span>
          </div>
        </Card>
      );
    case "leaderboard":
      return (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 18 }}>
          {[[2, 170, "#BFDBFE", "+$84K"], [1, 240, "#FFD9B0", "+$212K"], [3, 130, "#FDE68A", "+$41K"]].map(([r, h, c, v]) => (
            <div key={r as number} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 150 }}>
              <div style={{ display: "flex", width: 92, height: 92, borderRadius: 92, background: c as string, border: `5px solid ${r === 1 ? ORANGE : LINE}` }} />
              <span style={{ fontSize: 26, fontWeight: 800, color: GREEN, marginTop: 12 }}>{v}</span>
              <div style={{ display: "flex", marginTop: 12, width: 150, height: h as number, borderRadius: "22px 22px 0 0", background: r === 1 ? `linear-gradient(180deg, ${ORANGE}, #a84a0a)` : CARD, border: `1px solid ${LINE}`, alignItems: "flex-start", justifyContent: "center", paddingTop: 18, fontSize: 64, fontWeight: 800 }}>{r}</div>
            </div>
          ))}
        </div>
      );
    case "discover": {
      const aido = await dataUrl("discover/aido-icon.png");
      const tiles: [string, string][] = [["AIDO", "#0f172a"], ["Janus", "#111"], ["Bags", "#1a0f08"], ["Swap", "#0b1a12"], ["Studio", "#1b1030"], ["Live", "#2a0b0b"]];
      return (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, width: 480 }}>
          {tiles.map(([n, c], i) => (
            <div key={n} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 148, height: 148, borderRadius: 32, background: c, border: `1px solid ${LINE}` }}>
              {i === 0 && aido ? <img src={aido} width={64} height={64} style={{ borderRadius: 18 }} alt="" /> : <div style={{ display: "flex", width: 64, height: 64, borderRadius: 18, background: [ORANGE, GREEN, "#60a5fa", "#c084fc", RED][i % 5] }} />}
              <span style={{ fontSize: 22, fontWeight: 700, marginTop: 12 }}>{n}</span>
            </div>
          ))}
        </div>
      );
    }
    case "janus": {
      const mark = await dataUrl("janus/mark-white.png");
      return (
        <Card>
          <Row style={{ gap: 16 }}>{mark && <img src={mark} width={70} height={70} alt="" />}<span style={{ fontSize: 34, fontWeight: 800 }}>Janus</span><div style={{ display: "flex", marginLeft: "auto" }}><Pill text="ON" bg="rgba(34,197,94,0.15)" color={GREEN} /></div></Row>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 24 }}>
            {[["Bought $OMERO", "0.5 SOL", "#fff"], ["Take profit hit", "+92%", GREEN], ["Sold $PEPE", "+38%", GREEN], ["Stop loss", "-12%", RED]].map(([a, b, c]) => (
              <Row key={a} style={{ padding: "14px 18px", borderRadius: 18, background: "rgba(255,255,255,0.05)" }}><span style={{ fontSize: 23 }}>{a}</span><span style={{ marginLeft: "auto", fontSize: 23, fontWeight: 800, color: c }}>{b}</span></Row>
            ))}
          </div>
        </Card>
      );
    }
    case "live": {
      const img = await dataUrl("nft/omero-demo.png");
      return (
        <Card pad={0} style={{ overflow: "hidden" }}>
          <div style={{ display: "flex", height: 300, background: "linear-gradient(135deg,#2a1206,#0d0d10)", alignItems: "flex-end", justifyContent: "center", position: "relative" }}>
            {img && <img src={img} height={270} alt="" />}
            <Row style={{ position: "absolute", left: 18, top: 18, gap: 10 }}><Row style={{ gap: 8, padding: "8px 18px", borderRadius: 999, background: RED, fontSize: 22, fontWeight: 800 }}><div style={{ display: "flex", width: 12, height: 12, borderRadius: 12, background: "#fff" }} />LIVE</Row><Pill text="1.2K watching" bg="rgba(0,0,0,0.6)" color="#fff" /></Row>
          </div>
          <div style={{ display: "flex", flexDirection: "column", padding: 22, gap: 10 }}>
            <span style={{ fontSize: 28, fontWeight: 800 }}>Trading $OMERO live</span>
            <Lines n={1} w={[70]} />
          </div>
        </Card>
      );
    }
    case "drc20": {
      const doge = await dataUrl("doge.png");
      return (
        <Card>
          <Row style={{ gap: 18 }}>{doge && <img src={doge} width={100} height={100} style={{ borderRadius: 100 }} alt="" />}<div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: 36, fontWeight: 800 }}>DRC-20</span><span style={{ fontSize: 22, color: MUTED }}>Dogecoin inscriptions</span></div></Row>
          <div style={{ display: "flex", marginTop: 24, padding: 20, borderRadius: 20, background: "#0d0c10", fontFamily: "monospace", fontSize: 24, flexDirection: "column", gap: 6 }}>
            <span style={{ color: MUTED }}>{"{"}</span>
            <span style={{ color: "#fbbf24", marginLeft: 24 }}>{"\"p\": \"drc-20\","}</span>
            <span style={{ color: "#fbbf24", marginLeft: 24 }}>{"\"op\": \"mint\","}</span>
            <span style={{ color: "#fbbf24", marginLeft: 24 }}>{"\"tick\": \"omdo\""}</span>
            <span style={{ color: MUTED }}>{"}"}</span>
          </div>
          <Row style={{ marginTop: 24 }}><Btn text="Mint" /></Row>
        </Card>
      );
    }
  }
}

/** Image d'aperçu d'une section (utilisée par les fichiers opengraph-image et twitter-image). */
export async function sectionOg(s: Section) {
  const t = TEXT[s];
  const [right, f, icon] = await Promise.all([art(s), fonts(), dataUrl("omdot-icon.png")]);
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", overflow: "hidden", background: "linear-gradient(135deg, #0d0d10 0%, #141012 55%, #1a0f08 100%)", fontFamily: "Inter, sans-serif", color: "#fff" }}>
      <div style={{ position: "absolute", left: -160, top: -200, width: 700, height: 700, borderRadius: 700, background: "radial-gradient(circle, rgba(249,115,22,0.22) 0%, rgba(249,115,22,0) 70%)", display: "flex" }} />
      <div style={{ position: "absolute", right: -120, bottom: -220, width: 700, height: 700, borderRadius: 700, background: "radial-gradient(circle, rgba(249,115,22,0.16) 0%, rgba(249,115,22,0) 70%)", display: "flex" }} />
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 590, paddingLeft: 80, position: "relative" }}>
        <Row style={{ gap: 14 }}>
          {/* Logo de la même taille que le texte omdot.fun */}
          {icon && <img src={icon} width={30} height={30} style={{ borderRadius: 8 }} alt="" />}
          <span style={{ fontSize: 30, fontWeight: 800 }}>omdot.fun</span>
          <span style={{ fontSize: 26, color: MUTED }}>· {t.tag}</span>
        </Row>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 26, fontSize: 84, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2 }}>
          <span>{t.lines[0]}</span>
          <span style={{ color: ORANGE }}>{t.lines[1]}</span>
          <span>{t.lines[2]}</span>
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", paddingRight: 40, position: "relative" }}>{right}</div>
    </div>,
    { ...OG_SIZE, fonts: f },
  );
}
