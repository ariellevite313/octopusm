import { LeaderboardSwitch } from "@/components/leaderboard/leaderboard-switch";

export default function LeaderboardLayout({ children }: { children: React.ReactNode }) {
  return <><LeaderboardSwitch />{children}</>;
}
