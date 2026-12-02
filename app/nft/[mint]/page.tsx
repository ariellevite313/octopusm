import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NftItem } from "@/components/nft/nft-item";

export const metadata: Metadata = { title: "NFT", description: "Buy, sell and make offers on Solana NFTs on OM." };

export default async function NftItemPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) notFound();
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-4 lg:max-w-5xl lg:px-8">
      <NftItem mint={mint} />
    </div>
  );
}
