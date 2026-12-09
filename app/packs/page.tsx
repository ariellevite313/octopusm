import type { Metadata } from "next";
import { PacksView } from "@/components/packs/packs-view";

export const metadata: Metadata = { title: "Omero Packs", description: "Open Omero packs and win up to 10x in Omero." };

export default function PacksPage() {
  return <PacksView />;
}
