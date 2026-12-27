"use client";
/* eslint-disable @next/next/no-img-element */
/**
 * Étape « Choisir le destinataire » de l'envoi (inspirée de l'écran d'envoi de Phantom) :
 * champ adresse avec « Coller », scan de QR code (navigateurs qui ont BarcodeDetector), carnet des adresses récentes
 * (nommables, gardées dans ce navigateur seulement) et recherche des comptes OM par @nom.
 */
import { thumb } from "@/lib/thumb";
import { useEffect, useRef, useState } from "react";
import { Pencil, ScanLine, X } from "lucide-react";
import { useT } from "@/lib/i18n";

export type Chain = "solana" | "evm";
export type Recipient = { address: string; name?: string | null; avatar?: string | null };
type Saved = Recipient & { chain: Chain; at: number };
type OmUser = { wallet: string; username: string; name: string | null; avatar: string | null };

const KEY = "om-send-recent";
const isSolAddr = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const isEvmAddr = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);
export const validFor = (chain: Chain, s: string) => (chain === "solana" ? isSolAddr(s) : isEvmAddr(s));
export const short = (a: string) => `${a.slice(0, 4)}...${a.slice(-4)}`;

function readAll(): Saved[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeAll(v: Saved[]) { try { localStorage.setItem(KEY, JSON.stringify(v.slice(0, 30))); } catch { /* stockage indisponible */ } }

/** Après un envoi réussi : l'adresse remonte en tête des récents (le nom déjà donné est gardé). */
export function rememberRecipient(chain: Chain, r: Recipient) {
  const all = readAll();
  const old = all.find((x) => x.chain === chain && x.address === r.address);
  writeAll([{ ...old, ...r, name: old?.name ?? r.name ?? null, avatar: r.avatar ?? old?.avatar ?? null, chain, at: Date.now() }, ...all.filter((x) => x !== old)]);
}

/** Lit « solana:ADRESSE?amount=… » ou « ethereum:0x…@1 » en simple adresse. */
function fromQr(raw: string): string {
  const s = raw.trim().replace(/^(solana|ethereum):/i, "");
  return s.split(/[?@/]/)[0];
}

export function Avatar({ r, size = 48 }: { r: Recipient; size?: number }) {
  const label = (r.name ?? "").replace(/^@/, "").trim();
  const initials = label ? label.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() : r.address.slice(0, 2);
  return r.avatar
    ? <img src={thumb(r.avatar, size)} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />
    : <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-muted text-[15px] font-bold text-muted-foreground">{initials}</span>;
}

function Row({ r, onPick, onRename }: { r: Recipient; onPick: () => void; onRename?: (name: string) => void }) {
  const { tr } = useT();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(r.name ?? "");
  if (edit && onRename) return (
    <form onSubmit={(e) => { e.preventDefault(); onRename(v.trim().slice(0, 32)); setEdit(false); }} className="flex items-center gap-3 py-2.5">
      <Avatar r={{ ...r, name: v }} />
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { onRename(v.trim().slice(0, 32)); setEdit(false); }} placeholder={tr("Name")} className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-[16px] outline-none focus:border-foreground" />
    </form>
  );
  return (
    <div className="flex items-center gap-1">
      <button onClick={onPick} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 text-left active:opacity-60">
        <Avatar r={r} />
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-bold">{r.name || short(r.address)}</span>
          {r.name && <span className="num block text-[14px] text-muted-foreground">{short(r.address)}</span>}
        </span>
      </button>
      {onRename && <button onClick={() => { setV(r.name ?? ""); setEdit(true); }} aria-label={tr("Rename")} className="flex size-10 items-center justify-center rounded-full text-muted-foreground active:bg-muted"><Pencil className="size-4" /></button>}
    </div>
  );
}

export function RecipientStep({ chain, self, onPick }: { chain: Chain; self: string; onPick: (r: Recipient) => void }) {
  const { tr } = useT();
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<Saved[]>([]);
  const [users, setUsers] = useState<OmUser[]>([]);
  const [scan, setScan] = useState(false);
  const [canScan, setCanScan] = useState(false);
  useEffect(() => {
    setRecent(readAll().filter((x) => x.chain === chain && x.address !== self).sort((a, b) => b.at - a.at));
    setCanScan(typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia);
  }, [chain, self]);

  const text = q.trim();
  const isAddr = validFor(chain, text) && text !== self;
  // Recherche des comptes OM : « @nom » ou un mot qui n'est pas une adresse
  useEffect(() => {
    const term = text.replace(/^@/, "");
    if (!term || validFor(chain, text) || term.length > 30) { setUsers([]); return; }
    const t = setTimeout(() => {
      fetch(`/api/users/search?q=${encodeURIComponent(term)}`).then((r) => r.json())
        .then((j) => setUsers(((j.users ?? []) as OmUser[]).filter((u) => validFor(chain, u.wallet) && u.wallet !== self)))
        .catch(() => setUsers([]));
    }, 250);
    return () => clearTimeout(t);
  }, [text, chain, self]);

  async function paste() {
    try { const s = fromQr(await navigator.clipboard.readText()); if (s) setQ(s); } catch { /* accès refusé */ }
  }
  function rename(address: string, name: string) {
    const all = readAll().map((x) => (x.chain === chain && x.address === address ? { ...x, name: name || null } : x));
    writeAll(all);
    setRecent(all.filter((x) => x.chain === chain && x.address !== self).sort((a, b) => b.at - a.at));
  }
  const term = text.replace(/^@/, "").toLowerCase();
  const shown = term && !isAddr ? recent.filter((r) => (r.name ?? "").toLowerCase().includes(term) || r.address.toLowerCase().startsWith(term)) : recent;

  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="flex h-14 min-w-0 flex-1 items-center rounded-2xl border border-border bg-background pl-4 pr-1.5 focus-within:border-foreground">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Select or paste address")} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground" />
          {q ? <button onClick={() => setQ("")} aria-label={tr("Clear")} className="flex size-9 items-center justify-center rounded-full text-muted-foreground"><X className="size-4" /></button>
            : <button onClick={paste} className="h-11 rounded-full bg-muted px-4 text-[14px] font-bold">{tr("Paste")}</button>}
        </div>
        {canScan && <button onClick={() => setScan(true)} aria-label={tr("Scan QR code")} className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-border active:bg-muted"><ScanLine className="size-5" /></button>}
      </div>

      {text && !isAddr && validFor(chain, text) && <p className="mt-2 text-[13px] text-muted-foreground">{tr("This is your own address.")}</p>}

      <div className="mt-5 max-h-[52vh] overflow-y-auto">
        {isAddr && (
          <>
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{tr("Address")}</p>
            <Row r={recent.find((r) => r.address === text) ?? { address: text }} onPick={() => onPick(recent.find((r) => r.address === text) ?? { address: text })} />
          </>
        )}
        {users.length > 0 && (
          <div className="mb-3">
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{tr("OM users")}</p>
            {users.map((u) => { const r = { address: u.wallet, name: `@${u.username}`, avatar: u.avatar }; return <Row key={u.wallet} r={r} onPick={() => onPick(r)} />; })}
          </div>
        )}
        {!isAddr && shown.length > 0 && (
          <>
            <p className="mb-1 text-[12px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{tr("Recent addresses")}</p>
            {shown.map((r) => <Row key={r.address} r={r} onPick={() => onPick(r)} onRename={(n) => rename(r.address, n)} />)}
          </>
        )}
        {!isAddr && !users.length && !shown.length && (
          <p className="py-6 text-center text-[13px] text-muted-foreground">{text ? tr("No match. Paste a full address.") : tr("Paste an address, scan a QR code or search @username.")}</p>
        )}
      </div>
      {scan && <Scanner onClose={() => setScan(false)} onRead={(s) => { setScan(false); setQ(fromQr(s)); }} />}
    </div>
  );
}

/** Scan de QR code avec la caméra (BarcodeDetector du navigateur : Chrome Android, Edge…). */
function Scanner({ onClose, onRead }: { onClose: () => void; onRead: (s: string) => void }) {
  const { tr } = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const det = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
        while (!stop) {
          const codes = await det.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) { onRead(codes[0].rawValue); return; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch { setErr(tr("Camera unavailable")); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black">
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      <div className="relative size-64 rounded-3xl border-2 border-white/90" />
      <p className="relative mt-5 text-[14px] font-semibold text-white">{err || tr("Point at a wallet QR code")}</p>
      <button onClick={onClose} aria-label={tr("Close")} className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] flex size-11 items-center justify-center rounded-full bg-white/15 text-white"><X className="size-5" /></button>
    </div>
  );
}
