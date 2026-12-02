import { describe, expect, it } from "vitest";
import { bias, boll, candlesFromTrades, ema, kdj, macd, rsi, sar, sma, stochRsi, type Candle } from "@/lib/indicators";

const mk = (closes: number[]): Candle[] => closes.map((c, i) => ({ time: 1000 + i * 60, open: closes[i - 1] ?? c, high: c + 1, low: c - 1, close: c, volume: 10 }));
const up = mk(Array.from({ length: 60 }, (_, i) => 100 + i));

describe("indicators", () => {
  it("sma et ema suivent une hausse", () => {
    expect(sma(up, 5).at(-1)!.value).toBeCloseTo(157, 6);
    expect(ema(up, 5).at(-1)!.value).toBeGreaterThan(156);
  });
  it("rsi vaut 100 sans baisse", () => { expect(rsi(up).at(-1)!.value).toBe(100); });
  it("macd positif en hausse", () => { const m = macd(up); expect(m.dif.at(-1)!.value).toBeGreaterThan(0); expect(m.dea.length).toBeGreaterThan(0); });
  it("bollinger entoure le prix", () => { const b = boll(up); const i = b.mid.length - 1; expect(b.up[i].value).toBeGreaterThan(b.mid[i].value); expect(b.lo[i].value).toBeLessThan(b.mid[i].value); });
  it("sar sous le prix en hausse", () => { expect(sar(up).at(-1)!.value).toBeLessThan(159); });
  it("kdj, stoch rsi et bias se calculent", () => {
    expect(kdj(up).K.length).toBe(52);
    expect(stochRsi(mk(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i) * 5))).K.length).toBeGreaterThan(0);
    expect(bias(up, 6).at(-1)!.value).toBeGreaterThan(0);
  });
  it("bougies à la seconde depuis les trades, trous comblés", () => {
    const c = candlesFromTrades([{ price: 1, t: 0, usd: 5 }, { price: 2, t: 500, usd: 5 }, { price: 1.5, t: 3_000, usd: 5 }], 1);
    expect(c.map((x) => x.time)).toEqual([0, 1, 2, 3]);
    expect(c[0].high).toBe(2);
    expect(c[1].volume).toBe(0);
    expect(c[3].open).toBe(2);
  });
});
