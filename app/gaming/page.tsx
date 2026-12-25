import type { Metadata } from "next";
import { Gaming } from "@/components/gaming/gaming";

export const metadata: Metadata = { title: "OM Gaming", description: "Free games to play from OMdotfun, in partnership with Sefaco." };

export default function GamingPage() {
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 pt-4 sm:max-w-3xl sm:px-6 md:max-w-4xl lg:pt-6">
      <Gaming />
    </div>
  );
}
