import type { Metadata } from "next";
import { HackathonLanding } from "@/components/hackathon/hackathon-landing";

export const metadata: Metadata = {
  title: "OM Builders Hackathon",
  description: "Always open. Launch your token on OM, build a real community and graduate: half of the fees your token brought to OM come back to your project.",
};

export default function HackathonPage() {
  return <HackathonLanding />;
}
