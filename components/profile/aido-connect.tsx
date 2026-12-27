"use client";
/**
 * Relier OM et Aido : on ouvre Aido avec un code, la personne confirme là-bas, et cette fenêtre se met à jour seule.
 * Aido n'est pas un wallet : c'est lui qui demande la signature à MetaMask. Rien à copier ni à coller.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Mirage } from "@/components/shared/mirage";
import { useAuth } from "@/providers/auth-provider";
import { useT } from "@/lib/i18n";
import { aidoLinkMessage, showCode } from "@/lib/aido-link";
import { toHex } from "@/lib/wallet/walletconnect";

type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
export type AidoLink = { aido_address: string; aido_handle: string | null };

export function AidoConnect({ onLinked }: { onLinked: (l: AidoLink) => void }) {
  const { tr } = useT();
  const { walletAddress } = useAuth();
  const [start, setStart] = useState<{ code: string; url: string } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "waiting" | "expired" | "error">("loading");
  const [err, setErr] = useState("");
  const [signing, setSigning] = useState(false);
  const [eth, setEth] = useState<Eth | null>(null);
  const done = useRef(false), begun = useRef(false), end = useRef(0);

  const finish = useCallback((l: AidoLink) => {
    if (done.current) return;
    done.current = true;
    toast.success(tr("Aido account linked"));
    onLinked(l);
  }, [onLinked, tr]);

  const begin = useCallback(async () => {
    setState("loading"); setErr("");
    try {
      const r = await fetch("/api/aido-link", { method: "PUT" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Could not start the link, try again");
      if (j.ok) return finish(j);
      end.current = Date.now() + j.minutes * 60_000;
      setStart(j); setState("ready");
    } catch (e) { setErr((e as Error).message); setState("error"); }
  }, [finish]);

  useEffect(() => {
    // Extension ou navigateur de wallet, sinon le wallet EVM du compte OM (X, GitHub, Twitch), le même que dans Aido
    const w = window as unknown as { ethereum?: Eth; __omPrivyEvmProvider?: Eth };
    const find = () => setEth(w.__omPrivyEvmProvider ?? w.ethereum ?? null);
    find();
    window.addEventListener("om-evm-address", find);
    const late = setTimeout(find, 2500);
    if (!begun.current) { begun.current = true; void begin(); }
    return () => { clearTimeout(late); window.removeEventListener("om-evm-address", find); };
  }, [begin]);

  // On regarde si la confirmation est arrivée : toutes les 3 s, et tout de suite quand la personne revient sur la page
  const active = !!start && state !== "expired" && state !== "error" && state !== "loading";
  useEffect(() => {
    if (!active) return;
    let on = true;
    const look = async () => {
      if (!on || document.hidden) return;
      const j = await fetch("/api/aido-link", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!on) return;
      if (j?.link) return finish(j.link);
      if (Date.now() > end.current) setState("expired");
    };
    const t = setInterval(look, 3000);
    document.addEventListener("visibilitychange", look);
    return () => { on = false; clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [active, finish]);

  async function signHere() {
    if (!eth || !walletAddress) return;
    setSigning(true);
    try {
      const [addr] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const message = aidoLinkMessage(walletAddress, addr, new Date().toISOString());
      const signature = await eth.request({ method: "personal_sign", params: [toHex(message), addr] });
      const r = await fetch("/api/aido-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, signature }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Could not link");
      finish(j);
    } catch (e) { toast.error(tr((e as Error).message?.slice(0, 120) || "Could not link")); }
    setSigning(false);
  }

  const main = "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-50";
  if (state === "loading") return <div className="flex h-40 items-center justify-center"><Mirage className="size-6" /></div>;
  if (state === "error" || state === "expired") return (
    <div className="space-y-4 text-center">
      <p className="text-[15px] text-muted-foreground">{state === "expired" ? tr("The code has expired.") : tr(err)}</p>
      <button type="button" onClick={begin} className={main}>{tr("Try again")}</button>
    </div>
  );
  return (
    <div className="space-y-4">
      <ol className="space-y-2 text-[15px] text-foreground">
        <li>{tr("1. Open Aido.")}</li>
        <li>{tr("2. Tap Link, then approve the signature in MetaMask. It is free and moves no money.")}</li>
        <li>{tr("3. Come back here: it is done.")}</li>
      </ol>
      <a href={start!.url} target="_blank" rel="noopener" onClick={() => setState("waiting")} className={main}>{tr("Open Aido")}<ExternalLink className="size-4" /></a>
      {state === "waiting" && <p role="status" className="flex items-center justify-center gap-2 text-[13px] text-muted-foreground"><Mirage className="size-4" />{tr("Waiting for your confirmation in Aido…")}</p>}
      <div className="border-t border-border pt-4 text-center">
        <p className="text-[13px] text-muted-foreground">{tr("Aido is on another device? In Aido, open Settings, OMdotfun, and type this code:")}</p>
        <button type="button" aria-label={tr("Copy the code")} onClick={() => { navigator.clipboard?.writeText(showCode(start!.code)).then(() => toast.success(tr("Copied")), () => {}); }}
          className="num mt-2 inline-flex items-center gap-2 text-[26px] font-bold tracking-[.12em] text-foreground">{showCode(start!.code)}<Copy className="size-4 text-muted-foreground" /></button>
        <p className="text-[12px] text-muted-foreground">{tr("Valid for 10 minutes. Never give it to anyone.")}</p>
      </div>
      {eth && <button type="button" onClick={signHere} disabled={signing} className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-[14px] font-bold text-foreground disabled:opacity-50">{signing && <Mirage className="size-4" />}{tr("My Aido wallet is in this browser: sign here")}</button>}
    </div>
  );
}

/** Ce que la liaison apporte, montré une fois reliée. */
export function AidoDone({ link }: { link: AidoLink }) {
  const { tr } = useT();
  return (
    <p className="flex items-center gap-2 text-[15px] font-bold text-foreground"><Check className="size-5" />{link.aido_handle ? tr("Linked to @{name} on Aido", { name: link.aido_handle }) : tr("Aido account linked")}</p>
  );
}
