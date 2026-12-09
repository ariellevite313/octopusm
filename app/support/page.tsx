import type { Metadata } from "next";
import { SupportView } from "@/components/warren/support-view";

export const metadata: Metadata = { title: "Support omdot.fun", description: "Donate $WARREN to support omdot.fun." };

export default function SupportPage() {
  return <SupportView />;
}
