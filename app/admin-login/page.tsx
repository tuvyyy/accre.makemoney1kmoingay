import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { AdminThemeProvider } from "@/components/admin/AdminTheme";
import { isDevAdminAuthBypassEnabled } from "@/lib/auth/dev-admin-bypass";
import { redirect } from "next/navigation";

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (isDevAdminAuthBypassEnabled()) redirect("/admin");

  const { step } = await searchParams;
  return (
    <AdminThemeProvider>
      <AdminLoginForm initialStep={step === "mfa" ? "MFA" : "PASSWORD"} />
    </AdminThemeProvider>
  );
}
