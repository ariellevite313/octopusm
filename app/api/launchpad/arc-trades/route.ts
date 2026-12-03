/**
 * GET /api/launchpad/arc-trades?curveAddress=0x...&limit=500
 *
 * Trades d'une bonding curve Arc V2 (graphique, carte du fil, positions).
 * Les trades sont lus sur la blockchain par tranches de 2 000 blocs et mémorisés en base (table arc_trades) :
 * chaque appel ne lit que les nouveaux blocs. Le cron /api/cron/update-arc-trades garde tous les tokens à jour.
 */
import { NextResponse } from "next/server";
import { isRateLimit, readCurveTrades, syncCurveTrades } from "@/lib/arc-trades";

export const maxDuration = 60;

// Une page ouverte par beaucoup de monde ne relit pas la blockchain à chaque appel : au plus une lecture
// toutes les 20 s par token (le cron garde aussi tout à jour), et une seule à la fois.
const lastSync = new Map<string, number>();
const running = new Map<string, Promise<unknown>>();

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const curveAddress = searchParams.get("curveAddress");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "500") || 500, 1000);
  if (!curveAddress || !/^0x[0-9a-fA-F]{40}$/.test(curveAddress)) {
    return NextResponse.json({ error: "curveAddress required (0x…)" }, { status: 400 });
  }
  try {
    // Lit les nouveaux blocs (borné), puis renvoie ce qui est en base — même si la lecture RPC échoue
    const key = curveAddress.toLowerCase();
    if (running.has(key)) await running.get(key);
    else if (Date.now() - (lastSync.get(key) ?? 0) > 20_000) {
      lastSync.set(key, Date.now());
      if (lastSync.size > 5000) lastSync.delete(lastSync.keys().next().value as string);
      const job = syncCurveTrades(curveAddress, 40)
        .catch((e) => { if (!isRateLimit(e)) console.error("[arc-trades] sync:", e instanceof Error ? e.message.split("\n")[0] : e); })
        .finally(() => running.delete(key));
      running.set(key, job);
      await job;
    }
    const trades = await readCurveTrades(curveAddress, limit);
    return NextResponse.json({ trades }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[arc-trades]", err);
    return NextResponse.json({ error: "Could not load trades" }, { status: 500 });
  }
}
