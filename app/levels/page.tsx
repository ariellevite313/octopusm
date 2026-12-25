import type { Metadata } from "next";
import { LevelsPage } from "@/components/levels/levels-page";

export const metadata: Metadata = { title: "Levels", description: "Your earnings on OMdot.fun give you a level, a bigger referral share and optional bonuses." };

export default function Page() {
  return <LevelsPage />;
}
