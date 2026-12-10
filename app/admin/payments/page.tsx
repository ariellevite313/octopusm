import { guardAdminPage } from "@/lib/auth/guard-admin-page";
import type { Metadata } from "next";
import { getAllPayments, getPoolClaims, getUpdownClaims, getWithdrawalRequests, getPendingPaymentsCount } from "@/services/admin-service";
import { AdminPaymentsLoader } from "@/components/admin/admin-payments-loader";

export const metadata: Metadata = { title: "Payments -- Admin" };
export const revalidate = 0;

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; flow?: string }>;
}) {
  await guardAdminPage(); // chaque page vérifie l'admin elle-même (la mise en page seule ne suffit pas)
  const { status, flow } = await searchParams;
  const filter =
    status === "approved" || status === "rejected" || status === "pending" ? status : undefined;
  const flowFilter = flow || undefined;

  const showPools       = !flowFilter || flowFilter === "pools";
  const showUpdown      = !flowFilter || flowFilter === "updown";
  const showWithdrawals = !flowFilter || flowFilter === "withdrawals";

  const [paymentsRaw, poolClaims, updownClaims, withdrawals, pendingCount] = await Promise.all([
    flowFilter === "pools"
      ? getAllPayments(filter, "pool_prediction")
      : flowFilter === "updown" || flowFilter === "withdrawals"
      ? Promise.resolve([])
      : getAllPayments(filter, flowFilter),
    showPools       ? getPoolClaims(filter)          : [],
    showUpdown      ? getUpdownClaims(filter)        : [],
    showWithdrawals ? getWithdrawalRequests(filter)  : [],
    getPendingPaymentsCount(),
  ]);

  const payments = [...paymentsRaw, ...poolClaims, ...updownClaims, ...withdrawals].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">Payments</h1>
          {pendingCount > 0 && (
            <span className="rounded-full bg-orange-500 px-2 py-0.5 text-xs font-bold text-white">
              {pendingCount} pending
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          {payments.length} payment{payments.length !== 1 ? "s" : ""}
        </p>
      </div>
      <AdminPaymentsLoader
        payments={payments}
        currentFilter={filter}
        currentFlow={flowFilter}
        pendingCount={pendingCount}
      />
    </div>
  );
}
