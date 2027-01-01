import type { Metadata } from "next";
import { HackathonLanding } from "@/components/hackathon/hackathon-landing";

export const metadata: Metadata = {
  title: "OM Builders Hackathon",
  description: "Up to 100,000 USDC to win. Launch your token on OM, build and get your community to vote. Open until January 26.",
};

export default function HackathonPage() {
  return <HackathonLanding />;
}
