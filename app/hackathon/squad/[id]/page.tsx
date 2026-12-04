import type { Metadata } from "next";
import { SquadView } from "@/components/hackathon/squad-view";

export const metadata: Metadata = { title: "Squad · OM Builders Hackathon", description: "The team of a hackathon project and everyone who votes for it." };

export default async function SquadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SquadView id={id} />;
}
