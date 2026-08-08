import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { AdminThemeProvider } from "@/components/admin/AdminTheme";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { getAdminSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (isDevAdminAuthBypassEnabled()) redirect("/admin");

  const [{ step }, session] = await Promise.all([
    searchParams,
    getAdminSession(),
  ]);

  if (session?.mfaVerified) redirect("/admin");

  return (
    <AdminThemeProvider>
      <AdminLoginForm initialStep={step === "mfa" && session ? "MFA" : "PASSWORD"} />
    </AdminThemeProvider>
  );
}
