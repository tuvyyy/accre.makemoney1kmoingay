import { notFound } from "next/navigation";
import { AdminOtpCustomers } from "@/components/admin/AdminOtpCustomers";
import { otpPortalEnabled } from "@/lib/otp/portal-policy";
export const dynamic = "force-dynamic";
export default function Page() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.VERCEL ||
    process.env.OTP_LOCAL_PREVIEW !== "true" ||
    !otpPortalEnabled()
  )
    notFound();
  return (
    <main className="min-h-screen bg-slate-50 p-5">
      <div className="mx-auto max-w-7xl">
        <p className="mb-5 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
          Bản thử trên máy · database riêng · dữ liệu giả
        </p>
        <AdminOtpCustomers />
      </div>
    </main>
  );
}
