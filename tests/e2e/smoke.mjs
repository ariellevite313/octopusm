/**
 * Tests dans un vrai navigateur, au format téléphone : chaque page importante s'ouvre sans planter et sans déborder,
 * et les mises Up/Down ferment à l'heure. Usage : BASE=http://127.0.0.1:3100 node tests/e2e/smoke.mjs
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? "playwright");
const OPEN = "11111111-1111-4111-8111-111111111111", CLOSED = "22222222-2222-4222-8222-222222222222";
const BASE = process.env.BASE ?? "http://127.0.0.1:3100", SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PAGES = ["/", "/launchpad", "/launchpad/coming-soon", "/launchpad/create", "/terminal", "/messages", "/pools", "/updown", "/hackathon", "/hackathon/candidater", "/hackathon/classement", "/hackathon/infos", "/hackathon/projets", "/dashboard", "/discover", "/notifications", "/leaderboard", "/ambassadors", "/faq", "/gaming", "/guide", "/nft", "/packs"];

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "fr-FR", bypassCSP: true });
// Les fenêtres d'accueil (âge, visite guidée) sont déjà passées ; langue française
await ctx.addInitScript(() => { try { for (const [k, v] of Object.entries({ "octo-lang": "fr", om_age_ok_v2: "1" })) localStorage.setItem(k, v); sessionStorage.setItem("om-splash", "1"); } catch { /* ignore */ } });
let failed = 0;
const ok = (name, cond, more = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${more ? ` : ${more}` : ""}`); if (!cond) failed++; };

async function open(path) {
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  const res = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(2500);
  return { page, errors, res };
}

for (const path of PAGES) {
  const { page, errors, res } = await open(path);
  const text = await page.locator("body").innerText();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const crash = /Application error|Something went wrong|Internal Server Error/i.test(text);
  ok(path, res.status() < 400 && !crash && errors.length === 0 && over <= 1, [res.status() >= 400 && `HTTP ${res.status()}`, crash && "écran d'erreur", over > 1 && `déborde de ${over}px`, ...errors].filter(Boolean).join(" | "));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${path.replace(/\W+/g, "_") || "home"}.png` });
  await page.close();
}

{
  const a = await open(`/updown/${OPEN}`);
  const t = await a.page.locator("body").textContent();
  ok("Up/Down ouvert : heure de fermeture affichée", /Les prédictions ferment à|Predictions close at/.test(t), a.errors.join(" | "));
  if (SHOTS) await a.page.screenshot({ path: `${SHOTS}/updown_open.png`, fullPage: true });
  const b = await open(`/updown/${CLOSED}`);
  // Visible à l'écran, pas seulement présent dans la page
  const seen = await b.page.getByText(/Les prédictions sont fermées pour ce round/).filter({ visible: true }).count();
  ok("Up/Down à 15 min de la fin : mises fermées, et c'est dit à l'écran", seen > 0, b.errors.join(" | "));
  if (SHOTS) await b.page.screenshot({ path: `${SHOTS}/updown_closed.png`, fullPage: true });
}
{
  const { page, res } = await open("/messages");
  const p = res.headers()["permissions-policy"] ?? "";
  ok("micro permis pour les notes vocales", /microphone=\(self\)/.test(p) && (await page.evaluate(() => document.featurePolicy?.allowsFeature("microphone") ?? true)), p);
}
await browser.close();
console.log(failed ? `${failed} échec(s)` : "Tout est bon");
process.exit(failed ? 1 : 0);
