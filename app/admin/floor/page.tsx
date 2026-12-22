import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/services/admin-service";
import { FloorDraft } from "@/components/admin/floor-draft";

export const metadata: Metadata = { title: "Floor, brouillon" };

export default async function AdminFloorPage() {
  const isAdmin = await requireAdmin();
  if (!isAdmin) redirect("/");
  return <FloorDraft />;
}
