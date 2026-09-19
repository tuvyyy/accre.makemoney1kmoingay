import { redirect } from "next/navigation";

export default async function OrderLookupPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const accessToken = typeof query.access === "string" ? query.access : null;
  const suffix = accessToken ? `?access=${encodeURIComponent(accessToken)}` : "";

  redirect(`/order/${encodeURIComponent(code)}/payment${suffix}`);
}
