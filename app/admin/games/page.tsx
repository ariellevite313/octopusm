import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/services/admin-service";
import { AdminGames } from "@/components/admin/admin-games";

export const metadata: Metadata = { title: "Games · Admin" };
export const revalidate = 0;

export default async function AdminGamesPage() {
  if (!(await requireAdmin())) redirect("/");
  return <AdminGames />;
}
