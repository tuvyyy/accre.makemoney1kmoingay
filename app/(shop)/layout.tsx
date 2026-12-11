import { ShopShell } from "@/components/layout/ShopShell";
import { CustomerInitialLoader } from "@/components/loading/CustomerInitialLoader";
import { CustomerEmailPrompt } from "@/components/shop/CustomerEmailPrompt";
import { StorefrontActivityTracker } from "@/components/tracking/StorefrontActivityTracker";

export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShopShell>
      {children}
      <StorefrontActivityTracker />
      <CustomerInitialLoader />
      <CustomerEmailPrompt />
    </ShopShell>
  );
}
