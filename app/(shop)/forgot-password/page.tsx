import { ForgotPasswordScreen } from "@/components/shop/AuthScreens";
import { getPaymentSettings } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const support = await getPaymentSettings();
  return <ForgotPasswordScreen support={support} />;
}
