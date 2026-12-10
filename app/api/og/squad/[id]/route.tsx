/**
 * GET /api/og/squad/[id]?ref=CODE : carte de partage d'une squad (945 × 1074).
 * Propre à chaque squad : sa bannière en fond (sinon son logo flouté), sa carte SQUAD inclinée avec son logo,
 * son nom en lettres Bungee, sa description, la valeur détenue, ses membres (photos) et son token.
 * Bas : logo OMdotfun et code de parrainage.
 */
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createAdminClient } from "@/lib/supabase/server";
import { UUID_RE } from "@/lib/social/posts";
import { limited } from "@/lib/limit";
import { ogFonts } from "@/lib/og/brand";
import { localImage, remoteImage } from "@/lib/og/pnl-card";
import { loadTokenSquad } from "@/lib/squads";

const W = 945, H = 1074;
let bungee: Promise<Buffer | null> | null = null;
const squadFont = () => (bungee ??= readFile(path.join(process.cwd(), "assets", "fonts", "Bungee-Regular.ttf")).catch(() => null));
const usd = (n: number) => `$${n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  { const lim = await limited(req, "og-squad", 30); if (lim) return lim; }
  const { id } = await params;
  if (!UUID_RE.test(id)) return new Response("Invalid id", { status: 400 });
  const url = new URL(req.url);
  const ref = (url.searchParams.get("ref") ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = await loadTokenSquad(createAdminClient() as any, id).catch(() => null);
  if (!d) return new Response("Squad not found", { status: 404 });
  const s = d.squad;
  const faces = d.members.slice(0, 5);

  const [fonts, font, om, banner, logo, ...avatars] = await Promise.all([
    ogFonts(), squadFont(), localImage("omdot-icon.png"),
    remoteImage(s.banner ?? null, url.origin), remoteImage(s.logo, url.origin),
    ...faces.map((m) => remoteImage(m.avatar, url.origin)),
  ]);
  const bg = banner ?? logo;
  const ready = (!s.banner || !!banner) && (!s.logo || !!logo);
  const name = s.name.toUpperCase();
  const big = name.length > 14 ? 64 : name.length > 9 ? 80 : 96;
  const allFonts = [...(fonts ?? []), ...(font ? [{ name: "Bungee", data: font, weight: 400 as const, style: "normal" as const }] : [])];

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", background: "#f2f2f4", padding: 12, fontFamily: "Inter" }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, borderRadius: 30, overflow: "hidden", position: "relative", background: "#07070b", color: "#fff" }}>
          {/* Fond : la bannière (ou le logo) de la squad, assombrie vers le bas */}
          {bg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={bg} width={W - 24} height={640} style={{ position: "absolute", top: 0, left: 0, objectFit: "cover", opacity: banner ? 1 : 0.55 }} alt="" />
          )}
          <div style={{ position: "absolute", top: 0, left: 0, width: W - 24, height: 700, display: "flex", backgroundImage: "linear-gradient(to bottom, rgba(7,7,11,0.1) 0%, rgba(7,7,11,0.3) 50%, #07070b 92%)" }} />

          {/* Carte SQUAD inclinée */}
          <div style={{ display: "flex", position: "absolute", top: 190, left: 56, transform: "rotate(-6deg)", flexDirection: "column", alignItems: "center", width: 280, padding: "14px 14px 6px", background: "#f6f1e3", borderRadius: 30, boxShadow: "0 30px 60px rgba(0,0,0,0.55)" }}>
            {logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logo} width={252} height={252} style={{ borderRadius: 22, objectFit: "cover" }} alt="" />
              : <div style={{ width: 252, height: 252, borderRadius: 22, background: "rgba(0,0,0,0.1)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 90, color: "#07070b", fontFamily: "Bungee" }}>{s.name.slice(0, 2).toUpperCase()}</div>}
            <div style={{ display: "flex", fontFamily: "Bungee", fontSize: 40, color: "#07070b", marginTop: 6 }}>SQUAD</div>
          </div>

          {/* Valeur détenue, en haut à droite */}
          <div style={{ display: "flex", position: "absolute", top: 300, right: 48, flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: 66, fontWeight: 800, letterSpacing: -2, textShadow: "0 4px 24px rgba(0,0,0,0.6)" }}>{usd(s.valueUsd)}</div>
            <div style={{ display: "flex", fontSize: 26, color: "rgba(255,255,255,0.8)" }}>Held by the members</div>
          </div>

          {/* Nom, description, chiffres */}
          <div style={{ display: "flex", flexDirection: "column", position: "absolute", top: 610, left: 48, right: 48 }}>
            <div style={{ display: "flex", fontFamily: "Bungee", fontSize: big, lineHeight: 1.05 }}>{name}</div>
            {s.description && <div style={{ display: "flex", fontSize: 32, color: "#a6a6b2", marginTop: 14, maxHeight: 84, overflow: "hidden" }}>{s.description.slice(0, 110)}</div>}
            <div style={{ display: "flex", alignItems: "center", marginTop: 34 }}>
              <div style={{ display: "flex" }}>
                {avatars.map((a, i) => a
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img key={i} src={a} width={64} height={64} style={{ borderRadius: 32, border: "4px solid #07070b", marginLeft: i ? -18 : 0, objectFit: "cover" }} alt="" />
                  : <div key={i} style={{ width: 64, height: 64, borderRadius: 32, border: "4px solid #07070b", marginLeft: i ? -18 : 0, background: "#24242c", display: "flex" }} />)}
              </div>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 600, marginLeft: avatars.length ? 18 : 0 }}>{d.members.length} {d.members.length === 1 ? "member" : "members"}</div>
              {s.symbol && <div style={{ display: "flex", fontSize: 34, fontWeight: 800, marginLeft: 30, padding: "6px 20px", borderRadius: 999, background: "rgba(255,255,255,0.1)" }}>${s.symbol}</div>}
            </div>
          </div>
        </div>

        {/* Bas : OMdotfun et code */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "22px 20px 10px" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {om && <img src={om} width={84} height={84} style={{ objectFit: "contain" }} alt="" />}
            <div style={{ display: "flex", fontSize: 64, fontWeight: 800, color: "#07070b", letterSpacing: -2, marginLeft: 14 }}>omdotfun</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontSize: 28, color: "#8a8a96" }}>{ref ? "Join the squad with code" : "Join the squad on"}</div>
            <div style={{ display: "flex", fontSize: 38, fontWeight: 800, color: "#07070b", marginTop: 2 }}>{ref || "omdot.fun"}</div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: allFonts.length ? allFonts : undefined, headers: { "Cache-Control": ready ? "public, max-age=120, s-maxage=120" : "no-store", "X-Card-Ready": ready ? "1" : "0" } },
  );
}
