import type { Metadata } from "next";
import { AidoPage } from "@/components/profile/aido-page";

export const metadata: Metadata = { title: "Link Aido", description: "Link your Aido account and your OMdotfun account.", alternates: { canonical: "https://omdot.fun/aido" } };

export default function Page() { return <AidoPage />; }
