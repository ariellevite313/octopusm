import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { AdminOverview } from "@/components/admin/admin-overview";

export const metadata: Metadata = { title: "Admin - OMdotfun" };
export const revalidate = 0;

export default async function AdminPage() {
  await guardAdminPage(); // chaque page vérifie l'admin elle-même (la mise en page seule ne suffit pas)
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Overview</h1>
        <p className="mt-1 text-sm text-muted-foreground">Admin dashboard</p>
      </div>
      <AdminOverview />
    </div>
  );
}
