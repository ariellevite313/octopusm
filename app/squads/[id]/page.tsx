import { TokenSquadView } from "@/components/squads/token-squad-view";

export default async function SquadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TokenSquadView id={id} />;
}
