import { AdminTelegramWorkspace } from "@/components/admin/telegram/AdminTelegramWorkspace";
import { getTelegramAdminStats, getTelegramBroadcastProducts } from "@/lib/db/telegram-notifications";
import { requireAdminPagePermission } from "@/lib/auth/admin-page";

export const dynamic = "force-dynamic";

export default async function AdminTelegramPage() {
  await requireAdminPagePermission("marketing.read");
  const [stats, products] = await Promise.all([
    getTelegramAdminStats(),
    getTelegramBroadcastProducts(),
  ]);
  return (
    <AdminTelegramWorkspace
      botConfigured={Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim())}
      channelConfigured={/^-?\d{5,20}$/.test(process.env.TELEGRAM_CHANNEL_ID?.trim() ?? "")}
      products={products}
      stats={stats}
    />
  );
}
