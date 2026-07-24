import { Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { getSettings } from "@/lib/db";

export default async function AdminSettingsPage() {
  const settings = await getSettings();

  return (
    <>
      <Card>
        <div className="grid gap-5">
          <label className="flex items-center justify-between gap-4 rounded-md border border-slate-200 p-4">
            <span>
              <span className="block font-semibold text-ink">maintenance_mode</span>
              <span className="text-sm text-slate-500">Bật chế độ bảo trì shop.</span>
            </span>
            <input
              className="h-5 w-5 accent-mint"
              defaultChecked={settings.maintenance_mode}
              type="checkbox"
            />
          </label>

          <label className="grid gap-2">
            <span className="font-semibold text-ink">maintenance_message</span>
            <Input defaultValue={settings.maintenance_message} />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-md border border-slate-200 p-4">
            <span>
              <span className="block font-semibold text-ink">allow_new_orders</span>
              <span className="text-sm text-slate-500">Cho phép tạo đơn mới.</span>
            </span>
            <input
              className="h-5 w-5 accent-mint"
              defaultChecked={settings.allow_new_orders}
              type="checkbox"
            />
          </label>

          <label className="flex items-center justify-between gap-4 rounded-md border border-slate-200 p-4">
            <span>
              <span className="block font-semibold text-ink">allow_order_lookup</span>
              <span className="text-sm text-slate-500">Cho phép khách tra cứu đơn.</span>
            </span>
            <input
              className="h-5 w-5 accent-mint"
              defaultChecked={settings.allow_order_lookup}
              type="checkbox"
            />
          </label>

          <Button className="w-full sm:w-fit" disabled>
            <Save size={16} />
            Lưu ở đợt sau
          </Button>
        </div>
      </Card>
    </>
  );
}
