import { CircleAlert, CircleCheck, CircleMinus, WalletCards } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getProviderBalances, type ProviderBalance } from "@/lib/services/provider-balances";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

function formatBalance(balance: ProviderBalance) {
  if (balance.vndAmount !== undefined) {
    return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(balance.vndAmount)}đ`;
  }
  if (balance.amountText) {
    return balance.amountText;
  }

  if (balance.amount === undefined) {
    return "Chưa rõ";
  }

  const formatted = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 2,
  }).format(balance.amount);

  if (!balance.currency || balance.currency.toUpperCase() === "VND") {
    return `${formatted}đ`;
  }

  return `${formatted} ${balance.currency}`;
}

function walletBalance(balance: ProviderBalance) {
  if (balance.vndAmount === undefined || (!balance.amountText && balance.amount === undefined)) return null;
  if (balance.currency?.toUpperCase() === "VND") return null;
  if (balance.amountText) return balance.amountText;
  const amount = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(balance.amount ?? 0);
  return `${amount} ${balance.currency ?? ""}`.trim();
}

function unavailableWallet(balance: ProviderBalance) {
  return balance.code === "BLACKHATWORLD" && balance.status === "OK" && balance.vndAmount === undefined
    ? "Ví VND: API kho chưa cung cấp"
    : null;
}

function statusMeta(status: ProviderBalance["status"]) {
  if (status === "OK") {
    return {
      icon: CircleCheck,
      label: "Đã kết nối",
      tone: "green" as const,
    };
  }

  if (status === "SKIPPED") {
    return {
      icon: CircleMinus,
      label: "Thiếu cấu hình",
      tone: "gray" as const,
    };
  }

  return {
    icon: CircleAlert,
    label: "Lỗi",
    tone: "red" as const,
  };
}

export default async function AdminBalancesPage() {
  await requireAdminPagePermission("providers.read");
  const balances = await getProviderBalances();

  return (
    <>
      <div className="space-y-5">
        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
              <WalletCards size={20} />
            </span>
            <div>
              <h2 className="text-lg font-bold text-ink">Ví theo từng kho</h2>
              <p className="mt-1 text-sm text-slate-500">
                Dùng để kiểm nhanh số dư trước khi test mua/giao hàng tự động.
              </p>
            </div>
          </div>
          <Badge tone="blue">Server-side, không lộ API key</Badge>
        </Card>

        <Card className="p-0">
          <div className="table-scroll">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-4 py-3 font-semibold">Kho</th>
                  <th className="px-4 py-3 font-semibold">Endpoint</th>
                  <th className="px-4 py-3 font-semibold">Số dư</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {balances.map((balance) => {
                  const meta = statusMeta(balance.status);
                  const Icon = meta.icon;

                  return (
                    <tr className="border-b border-slate-100 last:border-0" key={balance.code}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{balance.name}</p>
                        <p className="mt-1 text-xs text-slate-400">{balance.code}</p>
                      </td>
                      <td className="max-w-[320px] px-4 py-3">
                        <code className="block truncate rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-500">
                          {balance.endpoint}
                        </code>
                      </td>
                      <td className="px-4 py-3 text-lg font-bold text-ink">
                        {balance.status === "OK" ? (
                          <div>
                            <div>{formatBalance(balance)}</div>
                            {walletBalance(balance) ? <div className="mt-1 text-xs font-medium text-slate-500">Ví khách hàng: {walletBalance(balance)}</div> : null}
                            {unavailableWallet(balance) ? <div className="mt-1 text-xs font-semibold text-amber-700">{unavailableWallet(balance)}</div> : null}
                          </div>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className="gap-1.5" tone={meta.tone}>
                          <Icon size={13} />
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{balance.message}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
