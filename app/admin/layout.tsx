import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { getAdminCustomerSummary, getAdminOrderSummary } from "@/lib/db/admin-summaries";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import styles from "@/components/admin/workspace.module.css";
import { AdminThemeProvider, AdminThemeToggle } from "@/components/admin/AdminTheme";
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
      <div className={styles.workspace}>
        <AdminSidebar
          email={session.email}
          initialOrderSummary={orderSummary}
          initialCustomerSummary={customerSummary}
          initialSupportAttention={supportAttention}
          role={session.role}
        />
        <main className={styles.main}>
          <header className={styles.top}>
            <AdminTopBarTitle />
            <div className={styles.search}><AdminGlobalSearch /></div>
            <AdminThemeToggle compact />
            <AdminLogoutButton />
          </header>
          <div className={styles.content}>
            {isDevAdminAuthBypassEnabled() ? (
              <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
                Đăng nhập admin đang được tạm tắt trên máy local. Production vẫn bắt buộc xác thực.
              </div>
            ) : null}
            {children}
          </div>
        </main>
      </div>
    </AdminThemeProvider>
  );
}
