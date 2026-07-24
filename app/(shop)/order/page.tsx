import { redirect } from "next/navigation";

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function OrderEntryPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string | string[];
    oid?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const orderCode = first(params.code) ?? first(params.oid);

  if (orderCode) {
    redirect(`/order/${encodeURIComponent(orderCode)}`);
  }

  redirect("/#products");
}
