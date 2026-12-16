import { redirect } from "next/navigation";
import { Shield } from "lucide-react";
import { requireAdmin } from "@/services/admin-service";
import { AdminMobileNav } from "@/components/admin/admin-mobile-nav";
import { AdminSideNav } from "@/components/admin/admin-side-nav";


export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const isAdmin = await requireAdmin();
  if (!isAdmin) redirect("/");

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-card md:flex">
        <div className="flex h-14 items-center gap-2 border-b border-border px-4">
          <span className="flex size-7 items-center justify-center rounded-lg bg-foreground text-background"><Shield className="size-4" /></span>
          <span className="text-sm font-bold tracking-tight">OMdot Admin</span>
        </div>
        <AdminSideNav />
      </aside>

      <AdminMobileNav />

      <main className="flex-1 overflow-y-auto pb-16 md:pb-0">
        <div className="mx-auto max-w-6xl px-4 py-8">{children}</div>
      </main>
    </div>
  );
}
