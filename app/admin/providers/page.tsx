import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getAdminProviders } from "@/lib/db/providers";
import type { Provider } from "@/types/providers";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function hasConfiguredApi(provider: Provider) {
  const hasUsableBaseUrl =
    Boolean(provider.base_url) &&
    !provider.base_url?.includes("example.com");
  const hasApiKey =
    Boolean(provider.api_key_env_name) &&
    Boolean(process.env[provider.api_key_env_name ?? ""]);

  return provider.type === "API" && provider.is_active && hasUsableBaseUrl && hasApiKey;
}

export default async function AdminProvidersPage() {
  await requireAdminPagePermission("providers.read");
  const providers = (await getAdminProviders()).filter(hasConfiguredApi);

  return (
    <>
      <Card className="p-0">
        <div className="table-scroll">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-4 py-3 font-semibold">Tên nguồn</th>
                <th className="px-4 py-3 font-semibold">Mã nguồn</th>
                <th className="px-4 py-3 font-semibold">Base URL</th>
                <th className="px-4 py-3 font-semibold">Env key</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Mô tả</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => (
                <tr className="border-b border-slate-100 last:border-0" key={provider.id}>
                  <td className="px-4 py-3 font-semibold text-ink">{provider.name}</td>
                  <td className="px-4 py-3">{provider.code}</td>
                  <td className="max-w-[260px] truncate px-4 py-3 text-slate-600">
                    {provider.base_url}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="blue">{provider.api_key_env_name}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone="green">Đã cấu hình</Badge>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {provider.description ?? "Chưa có mô tả"}
                  </td>
                </tr>
              ))}
              {providers.length === 0 ? (
                <tr>
                  <td className="px-4 py-8 text-center text-slate-500" colSpan={6}>
                    Chưa có provider API thật nào được cấu hình đủ base URL và API key.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
