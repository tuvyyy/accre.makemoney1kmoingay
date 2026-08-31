import "server-only";

import { env } from "@/lib/env";
import {
  claimAdminAlertDeliveries,
  detectAndEnqueueAdminAlerts,
  markAdminAlertSent,
  retryAdminAlert,
  type AdminAlertDelivery,
  type AdminAlertRecipient,
} from "@/lib/db/admin-alerts";
import { sendTelegramMessage } from "@/lib/telegram/api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEGRAM_CHAT_PATTERN = /^-?\d{5,20}$/;

function splitList(value: string | undefined) {
  return Array.from(new Set(
    (value ?? "").split(",").map((item) => item.trim()).filter(Boolean),
  ));
}

function readThreshold(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "3", 10);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100000, parsed)) : 3;
}

export function getAdminAlertConfiguration() {
  const telegramChatIds = splitList([
    process.env.ADMIN_ALERT_TELEGRAM_CHAT_ID,
    process.env.ADMIN_ALERT_TELEGRAM_CHAT_IDS,
  ].filter(Boolean).join(",")).filter((value) => TELEGRAM_CHAT_PATTERN.test(value));
  const emailRecipients = Array.from(new Set(
    splitList(process.env.ADMIN_ALERT_EMAIL_TO).map((value) => value.toLowerCase()),
  )).filter((value) => EMAIL_PATTERN.test(value));
  const emailEnabled = Boolean(
    process.env.RESEND_API_KEY?.trim()
      && process.env.ADMIN_ALERT_EMAIL_FROM?.trim()
      && emailRecipients.length,
  );
  const telegramEnabled = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && telegramChatIds.length);
  const recipients: AdminAlertRecipient[] = [
    ...(telegramEnabled
      ? telegramChatIds.map((recipient) => ({ channel: "TELEGRAM" as const, recipient }))
      : []),
    ...(emailEnabled
      ? emailRecipients.map((recipient) => ({ channel: "EMAIL" as const, recipient }))
      : []),
  ];

  return {
    emailEnabled,
    enabled: process.env.ADMIN_ALERTS_ENABLED !== "false",
    lowStockThreshold: readThreshold(process.env.ADMIN_LOW_STOCK_THRESHOLD),
    recipients,
    telegramEnabled,
  };
}

function htmlEscape(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function absoluteAdminUrl(path: string) {
  const base = env.appUrl.replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

function severityIcon(delivery: AdminAlertDelivery) {
  if (delivery.severity === "CRITICAL") return "🚨";
  if (delivery.severity === "WARNING") return "⚠️";
  return "🔔";
}

export function formatAdminAlertTelegram(delivery: AdminAlertDelivery) {
  const url = absoluteAdminUrl(delivery.action_path);
  return [
    `${severityIcon(delivery)} <b>${htmlEscape(delivery.title)}</b>`,
    "",
    htmlEscape(delivery.message),
    "",
    `<a href="${htmlEscape(url)}">Mở màn hình xử lý</a>`,
  ].join("\n");
}

export function formatAdminAlertEmail(delivery: AdminAlertDelivery) {
  const url = absoluteAdminUrl(delivery.action_path);
  const subject = `[${delivery.severity === "CRITICAL" ? "Khẩn" : "Vận hành"}] ${delivery.title}`;
  const text = `${delivery.title}\n\n${delivery.message}\n\nMở màn hình xử lý: ${url}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#172033">
      <p style="font-size:13px;font-weight:700;color:${delivery.severity === "CRITICAL" ? "#b91c1c" : "#b45309"}">
        ${htmlEscape(delivery.severity === "CRITICAL" ? "CẢNH BÁO KHẨN" : "CẢNH BÁO VẬN HÀNH")}
      </p>
      <h1 style="font-size:22px;line-height:1.3">${htmlEscape(delivery.title)}</h1>
      <p style="font-size:15px;line-height:1.65">${htmlEscape(delivery.message)}</p>
      <p style="margin-top:24px">
        <a href="${htmlEscape(url)}" style="display:inline-block;border-radius:8px;background:#172033;color:#fff;padding:11px 16px;text-decoration:none;font-weight:700">
          Mở màn hình xử lý
        </a>
      </p>
    </div>
  `.trim();
  return { html, subject, text };
}

async function sendEmail(delivery: AdminAlertDelivery) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.ADMIN_ALERT_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("Email admin alert is not configured");
  const content = formatAdminAlertEmail(delivery);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "Idempotency-Key": `admin-alert/${delivery.id}`,
    },
    body: JSON.stringify({
      from,
      to: [delivery.recipient],
      subject: content.subject,
      html: content.html,
      text: content.text,
    }),
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null) as {
    id?: string;
    message?: string;
    name?: string;
  } | null;
  if (!response.ok || !payload?.id) {
    const detail = payload?.message || payload?.name || "Unknown email provider error";
    throw new Error(`Email delivery failed (HTTP ${response.status}): ${detail.slice(0, 240)}`);
  }
  return payload.id;
}

async function deliver(delivery: AdminAlertDelivery) {
  if (delivery.channel === "EMAIL") return sendEmail(delivery);
  if (!TELEGRAM_CHAT_PATTERN.test(delivery.recipient)) {
    throw new Error("Invalid Telegram admin chat id");
  }
  const sent = await sendTelegramMessage(Number(delivery.recipient), formatAdminAlertTelegram(delivery), {
    parseMode: "HTML",
  });
  return String(sent.message_id);
}

function safeError(error: unknown) {
  return (error instanceof Error ? error.message : "Admin alert delivery failed")
    .replace(/https:\/\/api\.telegram\.org\/bot[^/\s]+/gi, "Telegram API")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .slice(0, 500);
}

export async function processAdminAlertBatch(limit = 25) {
  const deliveries = await claimAdminAlertDeliveries(limit);
  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (const delivery of deliveries) {
    try {
      const providerMessageId = await deliver(delivery);
      await markAdminAlertSent(delivery.id, providerMessageId);
      sent += 1;
    } catch (error) {
      await retryAdminAlert(delivery.id, delivery.attempts, safeError(error));
      if (delivery.attempts >= 5) failed += 1;
      else retried += 1;
    }
  }

  return { failed, processed: deliveries.length, retried, sent };
}

export async function runAdminAlertCycle(limit = 25) {
  const configuration = getAdminAlertConfiguration();
  if (!configuration.enabled) {
    return {
      configured: configuration.recipients.length > 0,
      enabled: false,
      eventsCreated: 0,
      failed: 0,
      processed: 0,
      retried: 0,
      sent: 0,
    };
  }
  if (configuration.recipients.length === 0) {
    return {
      configured: false,
      enabled: true,
      eventsCreated: 0,
      failed: 0,
      processed: 0,
      retried: 0,
      sent: 0,
    };
  }

  const detected = await detectAndEnqueueAdminAlerts({
    lowStockThreshold: configuration.lowStockThreshold,
    recipients: configuration.recipients,
  });
  const delivered = await processAdminAlertBatch(limit);
  return {
    configured: true,
    enabled: true,
    ...detected,
    ...delivered,
  };
}
