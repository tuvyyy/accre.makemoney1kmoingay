import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { ProviderHealthResetButton } from "@/components/admin/ProviderHealthResetButton";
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

function healthMeta(provider: Provider) {
  const status = (provider.health_status ?? "OK").toUpperCase();
  const failures = Number(provider.consecutive_failures ?? 0);
  const circuitOpenUntil = provider.circuit_open_until ? new Date(provider.circuit_open_until).getTime() : 0;
  const isOpen = Number.isFinite(circuitOpenUntil) && circuitOpenUntil > Date.now();
  const isHardFail = status === "FAIL" && (!provider.circuit_open_until || !Number.isFinite(circuitOpenUntil));

  if (isOpen || isHardFail) {
    return {
      tone: "red" as const,
      label: isOpen ? `Tạm ngắt (${failures} lỗi)` : "Lỗi (FAIL)",
      needsReset: true,
    };
  }
  if (status === "DEGRADED" || failures > 0) {
    return {
      tone: "amber" as const,
      label: `Cảnh báo (${failures}/5 lỗi)`,
      needsReset: true,
    };
  }
  return {
    tone: "green" as const,
    label: "Ổn định",
    needsReset: false,
  };
}

export default async function AdminProvidersPage() {
  await requireAdminPagePermission("providers.read");
  const providers = (await getAdminProviders()).filter(hasConfiguredApi);

  return (
    <>
      <Card className="p-0">
        <div className="table-scroll">
          <table className="w-full min-w-[980px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-4 py-3 font-semibold">Tên nguồn</th>
                <th className="px-4 py-3 font-semibold">Mã nguồn</th>
                <th className="px-4 py-3 font-semibold">Base URL</th>
                <th className="px-4 py-3 font-semibold">Env key</th>
                <th className="px-4 py-3 font-semibold">Sức khỏe API</th>
                <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => {
                const health = healthMeta(provider);
                return (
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
                      <Badge tone={health.tone}>{health.label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ProviderHealthResetButton
                        disabled={!health.needsReset}
                        providerCode={provider.code}
                      />
                    </td>
                  </tr>
                );
              })}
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
