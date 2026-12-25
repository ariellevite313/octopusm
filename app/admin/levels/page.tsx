import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { AdminLevels } from "@/components/admin/admin-levels";

export const metadata: Metadata = { title: "Levels · Admin" };
export const dynamic = "force-dynamic";

export default async function AdminLevelsPage() {
  await guardAdminPage(); // chaque page vérifie l'admin elle-même (la mise en page seule ne suffit pas)
  return <AdminLevels />;
}
