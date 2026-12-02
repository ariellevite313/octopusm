import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NftCollection } from "@/components/nft/nft-collection";

export const metadata: Metadata = { title: "NFT collection", description: "A Solana NFT collection on OM: items for sale, offers, activity and holders." };

export default async function NftCollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id)) notFound();
  return (
    <div className="mx-auto max-w-xl px-4 pt-0 sm:pt-4 lg:max-w-6xl lg:px-8">
      <NftCollection id={id} />
    </div>
  );
}
