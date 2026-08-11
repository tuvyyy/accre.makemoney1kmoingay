import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { getAdminCustomerSummary, getAdminOrderSummary } from "@/lib/db/admin-summaries";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { AdminThemeProvider } from "@/components/admin/AdminTheme";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();

  if (!session) redirect("/admin-login");
  if (!session.mfaVerified) redirect("/admin-login?step=mfa");

  const [orderSummary, customerSummary] = await Promise.all([
    getAdminOrderSummary(),
    getAdminCustomerSummary(),
  ]);

  return (
    <AdminThemeProvider>
      <div className="min-h-screen bg-cloud lg:flex">
        <AdminSidebar
          initialOrderSummary={orderSummary}
          initialCustomerSummary={customerSummary}
        />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {isDevAdminAuthBypassEnabled() ? (
            <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
              Đăng nhập admin đang được tạm tắt trên máy local. Production vẫn bắt buộc xác thực.
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </AdminThemeProvider>
  );
}
