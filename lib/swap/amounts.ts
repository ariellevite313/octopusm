"use client";
/** Montants et réglage anti-MEV, sans librairie blockchain. */
/** Protection anti-MEV, réglage de l'appareil (activée par défaut) */
export function mevOn(): boolean { try { return localStorage.getItem("om_mev") !== "0"; } catch { return true; } }
export function setMev(on: boolean) { try { localStorage.setItem("om_mev", on ? "1" : "0"); } catch { /* ignore */ } }

export function toRaw(ui: string, decimals: number): string | null {
  const s = ui.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return null;
  const [i, f = ""] = s.split(".");
  const raw = BigInt((i || "0") + f.slice(0, decimals).padEnd(decimals, "0"));
  return raw > 0n ? raw.toString() : null;
}

export function fromRaw(raw: string | bigint, decimals: number): number {
  return Number(BigInt(raw)) / 10 ** decimals;
}
