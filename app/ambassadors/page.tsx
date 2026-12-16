import type { Metadata } from "next";
import { AmbassadorsPage } from "@/components/ambassadors/ambassadors-page";

export const metadata: Metadata = { title: "Ambassador program", description: "Become an OMdotfun ambassador: 30% to 50% of the fees on your referrals, grade by grade." };

export default function Page() {
  return <AmbassadorsPage />;
}
