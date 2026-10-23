import { redirect } from "next/navigation";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";
export const dynamic = "force-dynamic";
export default async function Page() {
  await requireAdminPagePermission("customers.read");
  redirect("/admin/users");
}
