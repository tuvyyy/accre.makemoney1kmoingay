import { AdminOtpCustomers } from "@/components/admin/AdminOtpCustomers";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requireAdminPagePermission("customers.read");
  return (
    <>
      <AdminOtpTabs />
      {otpPortalEnabled() ? (
        <AdminOtpCustomers />
      ) : (
        <p className="rounded-xl border bg-white p-5 text-sm">
          Luồng khách đăng nhập lấy OTP chưa được bật. Cấu hình môi trường riêng
          và áp dụng migration 072 trước khi bật OTP_CUSTOMER_PORTAL_ENABLED.
        </p>
      )}
    </>
  );
}
