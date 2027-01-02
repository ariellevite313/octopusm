import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { AdminHackathonRewards } from "@/components/admin/admin-hackathon-rewards";
import { AdminLeaderboards } from "@/components/admin/admin-leaderboards";

export const metadata: Metadata = { title: "Leaderboards · Admin" };
export const dynamic = "force-dynamic";

export default async function AdminLeaderboardsPage() {
  await guardAdminPage();
  return <div className="space-y-6"><AdminLeaderboards /><AdminHackathonRewards /></div>;
}
