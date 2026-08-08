import { ShopShell } from "@/components/layout/ShopShell";
import { CustomerInitialLoader } from "@/components/loading/CustomerInitialLoader";

export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ShopShell>
      {children}
      <CustomerInitialLoader />
    </ShopShell>
  );
}
