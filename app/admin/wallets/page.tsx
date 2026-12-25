import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { AdminUsers } from "@/components/admin/admin-users";

export const metadata: Metadata = { title: "Users · Admin" };
export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  await guardAdminPage(); // chaque page vérifie l'admin elle-même (la mise en page seule ne suffit pas)
  return (
    <div>
      <h1 className="text-xl font-bold">Users</h1>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">Everyone who has connected to OM. Tap a person to see everything about the account.</p>
      <AdminUsers />
    </div>
  );
}
