import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isRemovedToken } from "@/lib/removed-tokens";
import { terminalMeta } from "@/lib/og/terminal-meta";
import { getLaunchpadTokenByMint } from "@/services/launchpad-service";
import { Terminal } from "@/components/terminal/terminal";

type Props = { searchParams: Promise<{ mint?: string | string[]; chain?: string | string[] }> };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const mint = one(sp.mint);
  const token = mint && /^[0-9A-Za-z]{32,44}$/.test(mint) ? await getLaunchpadTokenByMint(mint).catch(() => null) : null;
  return terminalMeta(mint, one(sp.chain), token);
}

export default async function TerminalPage({ searchParams }: Props) {
  const mint = one((await searchParams).mint);
  if (isRemovedToken(mint)) redirect("/terminal");
  return <Suspense><Terminal /></Suspense>;
}
