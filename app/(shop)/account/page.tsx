import { redirect } from "next/navigation";
import { AccountOrderList } from "@/components/shop/support/AccountOrderList";
import { AccountSupportShell } from "@/components/shop/support/AccountSupportShell";
import { getCustomerSession } from "@/lib/auth/session";
import { getAccountOrdersForCustomer } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function CustomerAccountPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/login");
  const orders = await getAccountOrdersForCustomer(session.customer_id);

  return (
    <AccountSupportShell active="orders" customerId={session.customer_id} email={session.email} name={session.name} orderCount={orders.length}>
      <AccountOrderList orders={orders} />
    </AccountSupportShell>
  );
}
