import type { Metadata } from "next";
import { TraderBoard } from "@/components/leaderboard/trader-board";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Top traders and squads on OMdotfun, ranked by realized gains.",
};

export default function LeaderboardPage() {
  return <TraderBoard />;
}
