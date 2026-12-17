import type { ReactNode } from "react";
import { VintageHeader, type NavigationSection } from "@/components/vintage/VintageHeader";
import { VintageShell } from "@/components/vintage/VintageShell";
import { getHeaderCustomer } from "@/lib/auth/header-customer";

/** Storefront page with the top menu: `section` is the menu item lit for this page. */
export async function StorefrontShell({ children, section }: { children: ReactNode; section: NavigationSection }) {
  const customer = await getHeaderCustomer();
  return <VintageShell header={<VintageHeader customer={customer} initialSection={section} />}>{children}</VintageShell>;
}
