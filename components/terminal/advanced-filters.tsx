"use client";

/**
 * Filtres du Terminal (comme les terminaux pro) : mots-clés à chercher ou à exclure, compte X, plateformes de lancement,
 * monnaie de la paire, puis « Chiffres » (min et max) et « Réseaux sociaux ». Filtres gardés sur l'appareil et,
 * une fois connecté, sur le compte (tous les appareils, et Janus peut les suivre). Filtres enregistrés sous un nom,
 * import et export en texte.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import type { TerminalToken } from "@/lib/terminal";
import { QUOTES, RANGE_KEYS, RANGE_META, SOCIAL_KEYS, SOCIAL_LABEL, cleanFilters, countFilters, padName, passes, type RangeKey, type TermFilters } from "@/lib/terminal-filters";
import { Segmented } from "@/components/motion/moments";

export type AdvFilters = TermFilters;
type Preset = { name: string; filters: TermFilters };
const KEY = "om_terminal_adv_v1";
const PKEY = "om_terminal_presets_v1";

const readLocal = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const writeLocal = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

export function useAdvFilters() {
  const { isAuthenticated, walletAddress } = useAuth();
  const [f, setF] = useState<TermFilters>({});
  const [presets, setPresets] = useState<Preset[]>([]);
  useEffect(() => { setF(cleanFilters(readLocal(KEY, {}))); setPresets(readLocal<Preset[]>(PKEY, [])); }, []);
  // Connecté : les filtres du compte passent avant ceux de l'appareil (sauf s'ils sont vides)
  useEffect(() => {
    if (!isAuthenticated || !walletAddress) return;
    fetch("/api/terminal/filters", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j) return;
      if (j.filters && countFilters(j.filters)) { setF(cleanFilters(j.filters)); writeLocal(KEY, j.filters); }
      if (Array.isArray(j.presets) && j.presets.length) { setPresets(j.presets); writeLocal(PKEY, j.presets); }
    }).catch(() => {});
  }, [isAuthenticated, walletAddress]);
  const push = useCallback((body: object) => {
    if (!isAuthenticated) return;
    fetch("/api/terminal/filters", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  }, [isAuthenticated]);
  const save = (v: TermFilters) => { const c = cleanFilters(v); setF(c); writeLocal(KEY, c); push({ filters: c }); };
  const savePresets = (p: Preset[]) => { setPresets(p); writeLocal(PKEY, p); push({ presets: p }); };
  const count = countFilters(f);
  const pass = (t: TerminalToken) => passes(t, f);
  return { f, save, count, pass, presets, savePresets };
}

/** Champ texte « mot1, mot2… » */
function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="block min-w-0">
      <span className="text-[13px] font-semibold text-foreground">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-1.5 h-10 w-full rounded-xl bg-muted px-3 text-[14px] outline-none placeholder:text-muted-foreground/60" />
    </label>
  );
}

/** Pastille à cocher (plateformes, monnaies) */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on}
      className={`flex h-8 max-w-full items-center gap-1.5 truncate rounded-full border px-3 text-[13px] font-semibold transition-colors ${on ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground"}`}>
      {on && <Check className="size-3.5 shrink-0" />}<span className="truncate">{children}</span>
    </button>
  );
}

function NumField({ value, onChange, ph, unit }: { value: string; onChange: (v: string) => void; ph: string; unit: string }) {
  return (
    <span className="relative min-w-0 flex-1">
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder={ph}
        className="num h-10 w-full rounded-xl bg-muted pl-3 pr-10 text-[14px] outline-none placeholder:text-muted-foreground/60" />
      {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-muted-foreground">{unit}</span>}
    </span>
  );
}

const toStr = (n: number | undefined) => (n == null ? "" : String(n));
const toNum = (s: string) => { const t = s.trim().replace(/[\s,$%]/g, ""); if (!t) return undefined; const n = Number(t.replace(/k$/i, "e3").replace(/m$/i, "e6")); return Number.isFinite(n) ? n : undefined; };

export function AdvFiltersForm({ value, onApply, pads = [], presets = [], onPresets }: {
  value: AdvFilters; onApply: (v: AdvFilters) => void;
  /** plateformes vues dans la liste actuelle (identifiants GeckoTerminal) */
  pads?: string[];
  presets?: Preset[]; onPresets?: (p: Preset[]) => void;
}) {
  const { tr } = useT();
  const [view, setView] = useState<"filters" | "saved">("filters");
  const [part, setPart] = useState<"metrics" | "socials">("metrics");
  const [d, setD] = useState<TermFilters>(value);
  const [nums, setNums] = useState<Record<string, string>>(() => Object.fromEntries(RANGE_KEYS.flatMap((k) => [[`${k}.min`, toStr(value.r?.[k]?.min)], [`${k}.max`, toStr(value.r?.[k]?.max)]])));
  const [io, setIo] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const allPads = useMemo(() => [...new Set([...pads, ...(d.pads ?? [])])].sort((a, b) => padName(a).localeCompare(padName(b))), [pads, d.pads]);
  const shownPads = showAll ? allPads : allPads.slice(0, 12);
  const nameRef = useRef<HTMLInputElement>(null);

  const build = (): TermFilters => {
    const r: TermFilters["r"] = {};
    for (const k of RANGE_KEYS) {
      const min = toNum(nums[`${k}.min`] ?? ""), max = toNum(nums[`${k}.max`] ?? "");
      if (min != null || max != null) r[k] = { ...(min != null ? { min } : {}), ...(max != null ? { max } : {}) };
    }
    return cleanFilters({ ...d, r });
  };
  const load = (f: TermFilters) => {
    setD(f);
    setNums(Object.fromEntries(RANGE_KEYS.flatMap((k) => [[`${k}.min`, toStr(f.r?.[k]?.min)], [`${k}.max`, toStr(f.r?.[k]?.max)]])));
  };
  const toggle = (k: "pads" | "quotes", v: string) => setD((x) => { const l = x[k] ?? []; return { ...x, [k]: l.includes(v) ? l.filter((y) => y !== v) : [...l, v] }; });

  function savePreset() {
    const name = nameRef.current?.value.trim();
    if (!name) { nameRef.current?.focus(); return; }
    onPresets?.([{ name: name.slice(0, 40), filters: build() }, ...presets.filter((p) => p.name !== name)].slice(0, 20));
    if (nameRef.current) nameRef.current.value = "";
    toast.success(tr("Filter saved"));
  }
  function doImport() {
    try { load(cleanFilters(JSON.parse(io ?? ""))); setIo(null); toast.success(tr("Filters imported")); }
    catch { toast.error(tr("This text is not a valid filter")); }
  }

  const row = (k: RangeKey) => {
    const u = RANGE_META[k].unit;
    return (
      <div key={k} className="flex items-center gap-2">
        <span className="w-28 shrink-0 text-[13px] font-medium text-foreground sm:w-36">{tr(RANGE_META[k].label)}</span>
        <NumField value={nums[`${k}.min`] ?? ""} onChange={(v) => setNums({ ...nums, [`${k}.min`]: v })} ph={tr("Min")} unit={u} />
        <NumField value={nums[`${k}.max`] ?? ""} onChange={(v) => setNums({ ...nums, [`${k}.max`]: v })} ph={tr("Max")} unit={u} />
      </div>
    );
  };

  return (
    <div>
      <div className="mb-4 flex gap-5 border-b border-border">
        {(["filters", "saved"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`-mb-px border-b-2 pb-2.5 text-[15px] font-bold ${view === v ? "border-foreground text-foreground" : "border-transparent text-muted-foreground"}`}>
            {v === "filters" ? tr("Filters") : <>{tr("Saved")}{presets.length > 0 && <span className="num ml-1.5 rounded-full bg-muted px-1.5 text-[11px]">{presets.length}</span>}</>}
          </button>
        ))}
      </div>

      {view === "saved" ? (
        <div className="space-y-2">
          {presets.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{tr("No saved filter yet.")}</p>}
          {presets.map((p) => (
            <div key={p.name} className="flex items-center gap-2 rounded-2xl border border-border px-3 py-2.5">
              <button onClick={() => { load(p.filters); setView("filters"); }} className="min-w-0 flex-1 text-left">
                <p className="truncate text-[15px] font-bold">{p.name}</p>
                <p className="num text-[12px] text-muted-foreground">{tr("{n} filters", { n: countFilters(p.filters) })}</p>
              </button>
              <button onClick={() => onApply(p.filters)} className="h-9 rounded-full bg-foreground px-4 text-[13px] font-bold text-background">{tr("Apply filters")}</button>
              <button onClick={() => onPresets?.(presets.filter((x) => x.name !== p.name))} aria-label={tr("Delete")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button>
            </div>
          ))}
        </div>
      ) : io !== null ? (
        <div className="space-y-3">
          <textarea value={io} onChange={(e) => setIo(e.target.value)} rows={8} spellCheck={false} className="w-full resize-none rounded-2xl bg-muted p-3 font-mono text-[12px] outline-none" />
          <div className="flex gap-2">
            <button onClick={() => setIo(null)} className="h-11 flex-1 rounded-2xl bg-muted text-[14px] font-semibold">{tr("Back")}</button>
            <button onClick={() => navigator.clipboard.writeText(io).then(() => toast.success(tr("Copied")), () => {})} className="h-11 flex-1 rounded-2xl border border-border text-[14px] font-semibold">{tr("Copy")}</button>
            <button onClick={doImport} className="h-11 flex-1 rounded-2xl bg-foreground text-[14px] font-bold text-background">{tr("Import")}</button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label={tr("Search keywords")} value={d.include ?? ""} onChange={(v) => setD({ ...d, include: v })} placeholder="keyword1, keyword2..." />
            <TextField label={tr("Exclude keywords")} value={d.exclude ?? ""} onChange={(v) => setD({ ...d, exclude: v })} placeholder="keyword1, keyword2..." />
            <TextField label={tr("Search X @handle")} value={d.handles ?? ""} onChange={(v) => setD({ ...d, handles: v })} placeholder="handle1, handle2..." />
          </div>

          {allPads.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[15px] font-bold">{tr("Launchpads")}</p>
                <button onClick={() => setD({ ...d, pads: d.pads?.length ? [] : allPads })} className="h-8 rounded-lg bg-muted px-3 text-[12px] font-bold">{d.pads?.length ? tr("Unselect all") : tr("Select all")}</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {shownPads.map((p) => <Chip key={p} on={!!d.pads?.includes(p)} onClick={() => toggle("pads", p)}>{padName(p)}</Chip>)}
                {allPads.length > 12 && <button onClick={() => setShowAll(!showAll)} className="h-8 rounded-full px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground">{showAll ? tr("Show less") : tr("Show more {n}", { n: allPads.length - 12 })}</button>}
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[15px] font-bold">{tr("Quote tokens")}</p>
              {!!d.quotes?.length && <button onClick={() => setD({ ...d, quotes: [] })} className="h-8 rounded-lg bg-muted px-3 text-[12px] font-bold">{tr("Unselect all")}</button>}
            </div>
            <div className="flex flex-wrap gap-2">
              {QUOTES.map((q) => <Chip key={q.key} on={!!d.quotes?.includes(q.key)} onClick={() => toggle("quotes", q.key)}>{q.key === "OTHERS" ? tr("Others") : q.label}</Chip>)}
            </div>
          </div>

          <Segmented value={part} onChange={setPart} options={[{ value: "metrics", label: tr("Metrics") }, { value: "socials", label: tr("Socials") }]} />
          {part === "metrics" ? (
            <div className="space-y-2">
              <div className="flex gap-2 pl-[120px] text-[11px] font-semibold uppercase tracking-wide text-muted-foreground sm:pl-[152px]"><span className="flex-1">{tr("Min")}</span><span className="flex-1">{tr("Max")}</span></div>
              {RANGE_KEYS.map(row)}
              <p className="pt-1 text-[12px] text-muted-foreground">{tr("K = thousands of dollars. You can type 10k or 2m.")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SOCIAL_KEYS.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-3 rounded-xl px-1 py-2">
                  <input type="checkbox" checked={!!d.s?.[k]} onChange={(e) => setD({ ...d, s: { ...d.s, [k]: e.target.checked } })} className="size-5 accent-foreground" />
                  <span className="text-[14px] font-medium">{tr(SOCIAL_LABEL[k])}</span>
                </label>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 border-t border-border pt-3">
            <input ref={nameRef} placeholder={tr("Name to save")} maxLength={40} className="h-10 min-w-0 flex-1 rounded-xl bg-muted px-3 text-[14px] outline-none placeholder:text-muted-foreground/60" />
            <button onClick={savePreset} className="h-10 rounded-xl border border-border px-4 text-[13px] font-bold">{tr("Save")}</button>
          </div>
        </div>
      )}

      {view === "filters" && io === null && (
        <div className="mt-4 flex gap-2">
          <button onClick={() => setIo(JSON.stringify(build()))} className="h-12 rounded-2xl bg-muted px-4 text-[14px] font-semibold">{tr("Import/Export")}</button>
          <button onClick={() => { load({}); onApply({}); }} className="h-12 flex-1 rounded-2xl bg-muted text-[15px] font-semibold text-foreground">{tr("Reset")}</button>
          <button onClick={() => onApply(build())} className="h-12 flex-1 rounded-2xl bg-foreground text-[15px] font-bold text-background">{tr("Apply filters")}</button>
        </div>
      )}
    </div>
  );
}
