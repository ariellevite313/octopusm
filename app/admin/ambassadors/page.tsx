import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { AdminAmbassadors } from "@/components/admin/admin-ambassadors";

export const metadata: Metadata = { title: "Ambassadors — Admin" };
export const dynamic = "force-dynamic";

export default async function AdminAmbassadorsPage() {
  await guardAdminPage(); // chaque page vérifie l'admin elle-même (la mise en page seule ne suffit pas)
  return <AdminAmbassadors />;
}
