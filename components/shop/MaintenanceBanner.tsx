import { AlertTriangle } from "lucide-react";
import type { AppSettings } from "@/types";

export function MaintenanceBanner({ settings }: { settings: AppSettings }) {
  if (!settings.maintenance_mode && settings.allow_new_orders) {
    return null;
  }

  return (
    <div className="customerContainer vintage-maintenance">
      <div className="vintage-maintenance__notice">
        <AlertTriangle className="mt-0.5 shrink-0" size={18} />
        <p>
          Shop đang bảo trì hoặc tạm ngưng nhận đơn mới. Các đơn cũ vẫn được xử
          lý bình thường.
        </p>
      </div>
    </div>
  );
}
