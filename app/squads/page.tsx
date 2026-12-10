import type { Metadata } from "next";
import { SquadsList } from "@/components/squads/squads-list";
import { LeaderboardSwitch } from "@/components/leaderboard/leaderboard-switch";

export const metadata: Metadata = { title: "Squads", description: "Squads gather the holders of a token on OMdotfun." };
export default function SquadsPage() { return <><LeaderboardSwitch /><SquadsList /></>; }
