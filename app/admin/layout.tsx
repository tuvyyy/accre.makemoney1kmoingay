import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { getAdminCustomerSummary, getAdminOrderSummary } from "@/lib/db/admin-summaries";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { AdminThemeProvider } from "@/components/admin/AdminTheme";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { getSupportAttentionCount } from "@/lib/db/support-cases";
import { hasAdminPermission } from "@/lib/auth/rbac";
import { AdminGlobalSearch } from "@/components/admin/AdminGlobalSearch";
import { AdminTopBarTitle } from "@/components/admin/AdminTopBarTitle";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();

  if (!session) redirect("/admin-login");
  if (!session.mfaVerified) redirect("/admin-login?step=mfa");

  const [orderSummary, customerSummary, supportAttention] = await Promise.all([
    hasAdminPermission(session.role, "orders.read")
      ? getAdminOrderSummary()
      : Promise.resolve({ total: 0, attention: 0, latestCreatedAt: null, latestUpdatedAt: null }),
    hasAdminPermission(session.role, "customers.read")
      ? getAdminCustomerSummary()
      : Promise.resolve({ total: 0, pending: 0 }),
    hasAdminPermission(session.role, "support.read")
      ? getSupportAttentionCount().catch(() => 0)
      : Promise.resolve(0),
  ]);

  return (
    <AdminThemeProvider>
      <div className="min-h-screen bg-cloud lg:flex">
        <AdminSidebar
          email={session.email}
          initialOrderSummary={orderSummary}
          initialCustomerSummary={customerSummary}
          initialSupportAttention={supportAttention}
          role={session.role}
        />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {isDevAdminAuthBypassEnabled() ? (
            <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
              Đăng nhập admin đang được tạm tắt trên máy local. Production vẫn bắt buộc xác thực.
            </div>
          ) : null}
          <div className="sticky top-[65px] z-40 -mx-4 -mt-2 mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-cloud/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-nowrap sm:px-6 lg:top-0 lg:-mx-8 lg:-mt-6 lg:px-8">
            <AdminTopBarTitle />
            <div className="order-3 w-full min-w-0 sm:order-none sm:ml-auto sm:max-w-md sm:flex-1 lg:max-w-xl">
              <AdminGlobalSearch />
            </div>
            <AdminLogoutButton />
          </div>
          {children}
        </main>
      </div>
    </AdminThemeProvider>
  );
}
