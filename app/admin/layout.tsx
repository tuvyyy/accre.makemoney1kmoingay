import {
  AdminSidebar,
  type AdminProductProviderTab,
} from "@/components/layout/AdminSidebar";
import { getAdminCustomerSummary, getAdminOrderSummary, getAdminProductProviderSummary } from "@/lib/db";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { AdminThemeProvider } from "@/components/admin/AdminTheme";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";

function buildProviderSummaryTabs(rows: AdminProductProviderTab[]) {
  const map = new Map<string, AdminProductProviderTab>();
  map.set("OWN_STORE", { code: "OWN_STORE", count: 0, name: "Kho của tôi" });

  for (const row of rows) {
    const current = map.get(row.code);
    map.set(row.code, current ? { ...current, count: current.count + row.count } : row);
  }

  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();

  if (!session) redirect("/admin-login");
  if (!session.mfaVerified) redirect("/admin-login?step=mfa");

  const [productProviders, orderSummary, customerSummary] = await Promise.all([
    getAdminProductProviderSummary(),
    getAdminOrderSummary(),
    getAdminCustomerSummary(),
  ]);
  const productTotal = productProviders.reduce((total, provider) => total + provider.count, 0);

  return (
    <AdminThemeProvider>
      <div className="min-h-screen bg-cloud lg:flex">
        <AdminSidebar
          initialOrderSummary={orderSummary}
          initialCustomerSummary={customerSummary}
          productProviderTabs={buildProviderSummaryTabs(productProviders)}
          productTotal={productTotal}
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
