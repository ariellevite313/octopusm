"use client";
/**
 * Page Développeurs : créer une app et sa clé API, voir ses chiffres, régler le wallet de paiement et les webhooks,
 * puis la documentation de l'API (swap qui paie l'app, lancement de tokens, données, prédictions, NFT, webhooks).
 */
import { useCallback, useEffect, useState } from "react";
import { Copy, Check, Trash2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";
import { Mirage } from "@/components/shared/mirage";

type App = { id: string; name: string; website: string | null; payout_wallet: string; key_prefix: string; status: string; webhook_url: string | null; webhook_events: string[]; created_at: string; last_used_at: string | null; swaps: number; launches: number };
const EVENTS = ["token.launched", "token.graduated", "swap.large", "nft.sold", "market.created", "market.resolved"];

function CopyLine({ text, mono = true }: { text: string; mono?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className={`flex w-full items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-left text-[13px] ${mono ? "font-mono" : ""}`}>
      <span className="min-w-0 flex-1 break-all">{text}</span>{done ? <Check className="size-4 shrink-0" /> : <Copy className="size-4 shrink-0" />}
    </button>
  );
}

async function call(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong, please try again");
  return j;
}

export function DevelopersView() {
  const { tr } = useT();
  const { isAuthenticated, walletAddress } = useAuth();
  const [apps, setApps] = useState<App[] | null>(null);
  const [name, setName] = useState("");
  const [site, setSite] = useState("");
  const [payout, setPayout] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [fresh, setFresh] = useState<{ id: string; key: string } | null>(null);
  const solana = isAuthenticated && !!walletAddress && !walletAddress.startsWith("0x");

  const load = useCallback(() => { call("/api/developers").then((j) => setApps(j.apps ?? [])).catch(() => setApps([])); }, []);
  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated, load]);
  useEffect(() => { if (walletAddress && !walletAddress.startsWith("0x")) setPayout((p) => p || walletAddress); }, [walletAddress]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(tr((e as Error).message)); }
    setBusy(null);
  }
  const create = () => run("create", async () => {
    const j = await call("/api/developers", { method: "POST", body: JSON.stringify({ name, website: site, payout_wallet: payout }) });
    setFresh({ id: j.app.id, key: j.key }); setName(""); setSite(""); load();
  });

  const inp = "h-12 w-full rounded-2xl border border-border bg-background px-4 text-[15px] outline-none focus:border-foreground";
  return (
    <main className="mx-auto max-w-3xl px-4 pb-32 pt-8">
      <h1 className="text-[28px] font-bold tracking-tight">{tr("Developers")}</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">{tr("Build on OMdotfun. Your app earns 40% of OM's swap fees on every swap it sends, paid in the same transaction.")}</p>

      {/* Mes apps */}
      <section className="mt-6 space-y-3">
        {!isAuthenticated ? (
          <button onClick={() => window.dispatchEvent(new CustomEvent("open-wallet-connect"))} className="h-12 w-full rounded-full bg-foreground text-[15px] font-bold text-background">{tr("Connect Wallet")}</button>
        ) : (
          <>
            {fresh && (
              <div className="rounded-[22px] border border-foreground p-4">
                <p className="text-[15px] font-bold">{tr("Your API key")}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">{tr("Copy it now: it is shown only once. Keep it on your server, never in a public app.")}</p>
                <div className="mt-3"><CopyLine text={fresh.key} /></div>
                <button onClick={() => setFresh(null)} className="mt-3 h-10 w-full rounded-full bg-muted text-[13px] font-bold">{tr("Done")}</button>
              </div>
            )}
            {apps === null ? <div className="flex justify-center py-8"><Mirage className="size-5 text-muted-foreground" /></div> : apps.map((a) => <AppCard key={a.id} app={a} busy={busy} run={run} onChange={load} onKey={(key) => setFresh({ id: a.id, key })} />)}
            <div className="rounded-[22px] border border-border bg-card p-4">
              <p className="text-[16px] font-bold">{tr("New app")}</p>
              <div className="mt-3 space-y-2">
                <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder={tr("App name")} className={inp} />
                <input value={site} onChange={(e) => setSite(e.target.value.trim())} placeholder="https://" className={inp} />
                <input value={payout} onChange={(e) => setPayout(e.target.value.trim())} placeholder={tr("Payout wallet (Solana)")} className={`${inp} font-mono text-[13px]`} />
              </div>
              {!solana && <p className="mt-2 text-[12px] text-muted-foreground">{tr("Your payout wallet must be a Solana address.")}</p>}
              <button onClick={create} disabled={!name.trim() || !payout || busy === "create"} className="mt-3 h-12 w-full rounded-full bg-foreground text-[15px] font-bold text-background disabled:opacity-40">
                {busy === "create" ? <Mirage className="mx-auto size-5" /> : tr("Create API key")}
              </button>
            </div>
          </>
        )}
      </section>

      <Docs />
    </main>
  );
}

function AppCard({ app, busy, run, onChange, onKey }: { app: App; busy: string | null; run: (k: string, fn: () => Promise<void>) => Promise<void>; onChange: () => void; onKey: (k: string) => void }) {
  const { tr } = useT();
  const [payout, setPayout] = useState(app.payout_wallet);
  const [hook, setHook] = useState(app.webhook_url ?? "");
  const [events, setEvents] = useState<string[]>(app.webhook_events ?? []);
  const [secret, setSecret] = useState<string | null>(null);
  const save = () => run(`s:${app.id}`, async () => {
    const j = await call(`/api/developers/${app.id}`, { method: "PATCH", body: JSON.stringify({ payout_wallet: payout, webhook_url: hook, webhook_events: events }) });
    if (j.webhook_secret) setSecret(j.webhook_secret);
    toast.success(tr("Saved")); onChange();
  });
  const inp = "h-11 w-full rounded-xl border border-border bg-background px-3 text-[13px] outline-none focus:border-foreground";
  return (
    <div className="rounded-[22px] border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[16px] font-bold">{app.name}</p>
        <span className="num rounded-full bg-muted px-2.5 py-1 font-mono text-[11px] text-muted-foreground">{app.key_prefix}…</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {([[tr("Swaps"), app.swaps], [tr("Launches"), app.launches], [tr("Last call"), app.last_used_at ? new Date(app.last_used_at).toLocaleDateString() : "-"]] as const).map(([k, v]) => (
          <div key={k}><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</p><p className="num text-[15px] font-bold">{v}</p></div>
        ))}
      </div>
      <label className="mt-3 block text-[12px] font-semibold text-muted-foreground">{tr("Payout wallet (Solana)")}<input value={payout} onChange={(e) => setPayout(e.target.value.trim())} className={`${inp} mt-1 font-mono`} /></label>
      <label className="mt-2 block text-[12px] font-semibold text-muted-foreground">{tr("Webhook URL")}<input value={hook} onChange={(e) => setHook(e.target.value.trim())} placeholder="https://" className={`${inp} mt-1`} /></label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EVENTS.map((e) => (
          <button key={e} onClick={() => setEvents(events.includes(e) ? events.filter((x) => x !== e) : [...events, e])} className={`h-8 rounded-full px-3 font-mono text-[11px] font-semibold ${events.includes(e) ? "bg-foreground text-background" : "bg-muted text-muted-foreground"}`}>{e}</button>
        ))}
      </div>
      {secret && <div className="mt-2"><p className="text-[12px] text-muted-foreground">{tr("Webhook secret (shown once):")}</p><CopyLine text={secret} /></div>}
      <div className="mt-3 flex gap-2">
        <button onClick={save} disabled={busy === `s:${app.id}`} className="h-10 flex-1 rounded-full bg-foreground text-[13px] font-bold text-background">{busy === `s:${app.id}` ? <Mirage className="mx-auto size-4" /> : tr("Save")}</button>
        <button onClick={() => run(`r:${app.id}`, async () => { const j = await call(`/api/developers/${app.id}`, { method: "POST", body: JSON.stringify({ action: "rotate" }) }); onKey(j.key); onChange(); })} title={tr("New key")} aria-label={tr("New key")} className="flex size-10 items-center justify-center rounded-full border border-border"><RefreshCw className="size-4" /></button>
        <button onClick={() => run(`d:${app.id}`, async () => { await call(`/api/developers/${app.id}`, { method: "DELETE" }); onChange(); })} title={tr("Delete")} aria-label={tr("Delete")} className="flex size-10 items-center justify-center rounded-full border border-border"><Trash2 className="size-4" /></button>
      </div>
    </div>
  );
}

const SWAP_EXAMPLE = `const KEY = process.env.OM_API_KEY; // server side only
const om = (path, body) => fetch("https://omdot.fun" + path, {
  method: body ? "POST" : "GET",
  headers: { "Content-Type": "application/json", "x-om-key": KEY },
  body: body && JSON.stringify(body),
}).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; });

// 1. Build the swap for your user (0.1 SOL to BONK)
const { swap_id, tx, partner_bps } = await om("/api/v1/swap/tx", {
  taker: userWallet,
  inputMint: "So11111111111111111111111111111111111111112",
  outputMint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  amount: "100000000", slippageBps: 100,
});
// 2. The user signs in your app (wallet adapter), then you send it
const signed = await wallet.signTransaction(VersionedTransaction.deserialize(Buffer.from(tx, "base64")));
const { signature } = await om("/api/v1/swap/send", { swap_id, tx: Buffer.from(signed.serialize()).toString("base64") });`;

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/api/v1/swap/quote", "Price, OM fee and your share for a swap (inputMint, outputMint, amount, slippageBps)"],
  ["POST", "/api/v1/swap/tx", "Unsigned swap for your user. Your 40% of OM's fee is paid to your wallet in the same transaction"],
  ["POST", "/api/v1/swap/send", "Send a signed swap (private Jito bundle, then RPC)"],
  ["POST", "/api/v1/launch", "Launch a Solana token. Add partner_fee_sol to charge your own fee (paid by the creator to your wallet, OM fees unchanged)"],
  ["GET", "/api/v1/tokens", "Trending, new or top volume tokens with OM's wallet tracking (KOLs, smart money, top 10, dev)"],
  ["GET", "/api/v1/tokens/{mint}", "One token with the same data"],
  ["GET", "/api/v1/markets", "Prediction markets (active, closed, resolved)"],
  ["POST", "/api/v1/markets/{id}/predict", "Unsigned USDC prediction. 40% of OM's commission on your users' predictions goes to your wallet at resolution"],
  ["POST", "/api/v1/markets/{id}/confirm", "Record the prediction after it is sent"],
  ["GET", "/api/v1/nft/listings", "NFTs for sale on OM"],
  ["GET", "/api/v1/nft/item/{mint}", "One NFT: details, listing, offers, sales"],
  ["POST", "/api/v1/nft/buy", "Unsigned purchase. 40% of OM's 1% fee goes to your wallet in the same transaction"],
  ["POST", "/api/v1/nft/submit", "Send the signed purchase (OM adds its signature to transfer the NFT)"],
];

function Docs() {
  const { tr } = useT();
  return (
    <section className="mt-10">
      <h2 className="text-[22px] font-bold">{tr("API")}</h2>
      <p className="mt-2 text-[14px] text-muted-foreground">{tr("Send your key in the x-om-key header. OM never holds your users' keys: every transaction is signed by the user's wallet.")}</p>
      <div className="mt-4 divide-y divide-border overflow-hidden rounded-[22px] border border-border bg-card">
        {ENDPOINTS.map(([m, p, d]) => (
          <div key={m + p} className="px-4 py-3">
            <p className="flex items-center gap-2 font-mono text-[13px]"><span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold">{m}</span><span className="break-all font-semibold">{p}</span></p>
            <p className="mt-1 text-[13px] text-muted-foreground">{tr(d)}</p>
          </div>
        ))}
      </div>
      <h3 className="mt-6 text-[17px] font-bold">{tr("Swap example")}</h3>
      <pre className="mt-2 overflow-x-auto rounded-2xl border border-border bg-muted/40 p-4 text-[12px] leading-relaxed"><code>{SWAP_EXAMPLE}</code></pre>
      <h3 className="mt-6 text-[17px] font-bold">{tr("Webhooks")}</h3>
      <p className="mt-2 text-[14px] text-muted-foreground">{tr("OM sends a POST with a JSON body { id, event, created_at, data } to your URL. Check the x-om-signature header: HMAC-SHA256 of the raw body with your webhook secret, in hex. Failed deliveries are retried for about 15 hours.")}</p>
      <h3 className="mt-6 text-[17px] font-bold">{tr("Limits")}</h3>
      <p className="mt-2 text-[14px] text-muted-foreground">{tr("About 120 calls per minute per key (240 for read only routes). The 40% share applies to swaps with OM's full fee (0.3%); swaps of major tokens (0.03%) give no share. Abusive keys are blocked.")}</p>
    </section>
  );
}
