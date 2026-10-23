import { notFound, redirect } from "next/navigation";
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
  redirect("/admin/users");
}
