import { SquadCreate } from "@/components/squads/squad-create";

export default async function NewSquadPage({ searchParams }: { searchParams: Promise<{ mint?: string }> }) {
  const { mint } = await searchParams;
  return <SquadCreate initialMint={typeof mint === "string" ? mint : ""} />;
}
