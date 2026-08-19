const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

if (!token) {
  console.error("TELEGRAM_BOT_TOKEN is not configured.");
  process.exit(1);
}

const commands = [
  { command: "start", description: "Mở menu chính" },
  { command: "menu", description: "Mở menu sản phẩm" },
  { command: "orders", description: "Xem đơn hàng của tôi" },
  { command: "support", description: "Liên hệ hỗ trợ" },
];

async function telegram(method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    throw new Error(`Telegram ${method} failed (${response.status}): ${payload?.description ?? "unknown error"}`);
  }
}

await telegram("setMyCommands", { commands });
await telegram("setChatMenuButton", { menu_button: { type: "commands" } });

console.log("Telegram command menu configured: /start, /menu, /orders, /support");
