"use client";

/**
 * Entrée et sortie en monnaie locale par mobile money (MTN, Moov, Orange, Wave…), chez Fonbnk.
 * Simple lien vers leur page : OM ne touche ni l'argent ni l'identité et ne prend aucune commission.
 * L'adresse est copiée au clic (la remplir d'avance demande un compte marchand vérifié chez Fonbnk).
 */
import { ExternalLink, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";

const BASE = "https://pay.fonbnk.com";
const QUERY = "network=SOLANA&asset=USDC";

export function MobileMoney({ mode, address }: { mode: "in" | "out"; address?: string }) {
  const { tr } = useT();
  const buy = mode === "in";
  return (
    <a
      href={buy ? `${BASE}/?${QUERY}` : `${BASE}/offramp?${QUERY}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => { if (buy && address) void navigator.clipboard?.writeText(address).then(() => toast.success(tr("Address copied: paste it on the next page"))).catch(() => {}); }}
      className="mt-5 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground"
    >
      <Smartphone className="size-6 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">{buy ? tr("Add money with mobile money") : tr("Withdraw to mobile money")}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{buy ? tr("Pay in your local currency, receive USDC on Solana. Africa only.") : tr("Sell USDC and receive your local currency. Africa only.")}</span>
        <span className="mt-1.5 block text-[12px] leading-snug text-muted-foreground">{tr("Service by Fonbnk, with its own fees and identity check. OM takes no commission.")}</span>
      </span>
      <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
    </a>
  );
}
