import { AdminTelegramWorkspace } from "@/components/admin/telegram/AdminTelegramWorkspace";
import { getTelegramAdminStats, getTelegramBroadcastProducts } from "@/lib/db/telegram-notifications";

export const dynamic = "force-dynamic";

export default async function AdminTelegramPage() {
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
