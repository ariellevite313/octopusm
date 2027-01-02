import type { Metadata } from "next";
import { HackathonHome } from "@/components/hackathon/hackathon-home";

export const metadata: Metadata = {
  title: "OM Builders Hackathon · Projects",
  description: "The projects registered in the OM hackathon, by category.",
};

export default function HackathonProjectsPage() {
  return <HackathonHome />;
}
