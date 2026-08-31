import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildOrderAlert } from "@/lib/db/admin-alerts";
import {
  formatAdminAlertEmail,
  formatAdminAlertTelegram,
  getAdminAlertConfiguration,
} from "@/lib/services/admin-alert-service";
import type { AdminAlertDelivery } from "@/lib/db/admin-alerts";

const originalEnv = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

const baseCandidate = {
  id: "00000000-0000-4000-8000-000000000001",
  order_code: "ORD-001",
  product_name: "Google Drive",
  fulfillment_type: "API",
  payment_review_reason: null,
  status: "DA_THANH_TOAN",
  updated_at: "2026-08-31T12:00:00.000Z",
  issue_kind: "PAID_WAITING" as const,
  latest_fulfillment_id: null,
  latest_fulfillment_status: null,
  latest_fulfillment_error: null,
  latest_fulfillment_updated_at: null,
  pending_payment_event_id: null,
};

function delivery(overrides: Partial<AdminAlertDelivery> = {}): AdminAlertDelivery {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    event_id: "00000000-0000-4000-8000-000000000011",
    channel: "TELEGRAM",
    recipient: "123456789",
    attempts: 1,
    alert_type: "ORDER_ATTENTION",
    severity: "WARNING",
    title: "Đơn cần xử lý <ngay>",
    message: "Mở đơn & kiểm tra.",
    action_path: "/admin/orders/ORD-001",
    payload: {},
    ...overrides,
  };
}

describe("proactive admin alert configuration", () => {
  it("enables Telegram and email independently and removes duplicate recipients", () => {
    process.env.TELEGRAM_BOT_TOKEN = "bot-token";
    process.env.ADMIN_ALERT_TELEGRAM_CHAT_ID = "123456789";
    process.env.ADMIN_ALERT_TELEGRAM_CHAT_IDS = "123456789, -1001234567890";
    process.env.RESEND_API_KEY = "re_test";
    process.env.ADMIN_ALERT_EMAIL_FROM = "Shop <alerts@example.com>";
    process.env.ADMIN_ALERT_EMAIL_TO = "OWNER@example.com, owner@example.com";
    process.env.ADMIN_LOW_STOCK_THRESHOLD = "4";

    const config = getAdminAlertConfiguration();
    expect(config.telegramEnabled).toBe(true);
    expect(config.emailEnabled).toBe(true);
    expect(config.lowStockThreshold).toBe(4);
    expect(config.recipients).toEqual([
      { channel: "TELEGRAM", recipient: "123456789" },
      { channel: "TELEGRAM", recipient: "-1001234567890" },
      { channel: "EMAIL", recipient: "owner@example.com" },
    ]);
  });

  it("does not silently send private operations alerts to the public Telegram channel", () => {
    process.env.TELEGRAM_BOT_TOKEN = "bot-token";
    process.env.TELEGRAM_CHANNEL_ID = "-1009999999999";
    delete process.env.ADMIN_ALERT_TELEGRAM_CHAT_ID;
    delete process.env.ADMIN_ALERT_TELEGRAM_CHAT_IDS;
    delete process.env.RESEND_API_KEY;

    const config = getAdminAlertConfiguration();
    expect(config.telegramEnabled).toBe(false);
    expect(config.recipients).toEqual([]);
  });
});

describe("proactive admin alert classification", () => {
  it("separates late money from generic order attention and blocks unsafe delivery", () => {
    const alert = buildOrderAlert({
      ...baseCandidate,
      issue_kind: "PAYMENT_REVIEW",
      payment_review_reason: "LATE_AFTER_CANCELLATION",
      pending_payment_event_id: "00000000-0000-4000-8000-000000000099",
      status: "DA_HUY",
    });
    expect(alert.alertType).toBe("PAYMENT_LATE");
    expect(alert.severity).toBe("CRITICAL");
    expect(alert.dedupeKey).toContain("00000000-0000-4000-8000-000000000099");
    expect(alert.message).toContain("khóa giao hàng");
    expect(alert.message).toContain("hoàn tiền");
  });

  it("tells the operator not to retry an ambiguous provider result", () => {
    const alert = buildOrderAlert({
      ...baseCandidate,
      issue_kind: "FULFILLMENT_UNKNOWN",
      latest_fulfillment_id: "00000000-0000-4000-8000-000000000088",
      latest_fulfillment_status: "UNKNOWN",
      latest_fulfillment_error: "Timeout after provider accepted request",
      status: "DANG_GOI_API",
    });
    expect(alert.alertType).toBe("FULFILLMENT_FAILED");
    expect(alert.severity).toBe("CRITICAL");
    expect(alert.message).toContain("không thử lại");
    expect(alert.message).toContain("đối soát");
  });

  it("keeps paid waiting and manual delivery in the general attention queue", () => {
    const alert = buildOrderAlert(baseCandidate);
    expect(alert.alertType).toBe("ORDER_ATTENTION");
    expect(alert.message).toContain("đã nhận tiền");
    expect(alert.actionPath).toBe("/admin/orders/ORD-001");
  });
});

describe("proactive admin alert delivery safety", () => {
  it("escapes untrusted text in Telegram HTML and email HTML", () => {
    const telegram = formatAdminAlertTelegram(delivery());
    const email = formatAdminAlertEmail(delivery({ channel: "EMAIL", recipient: "owner@example.com" }));
    expect(telegram).toContain("&lt;ngay&gt;");
    expect(telegram).toContain("Mở màn hình xử lý");
    expect(telegram).not.toContain("<ngay>");
    expect(email.html).toContain("&lt;ngay&gt;");
    expect(email.text).toContain("/admin/orders/ORD-001");
  });

  it("uses a durable outbox, transition-based stock alerts and authenticated cron", () => {
    const migration = readFileSync("supabase/migrations/061_admin_proactive_alerts.sql", "utf8");
    const database = readFileSync("lib/db/admin-alerts.ts", "utf8");
    const service = readFileSync("lib/services/admin-alert-service.ts", "utf8");
    const route = readFileSync("app/api/cron/admin-alerts/route.ts", "utf8");
    const webhook = readFileSync("app/api/webhooks/payment/payos/route.ts", "utf8");

    expect(migration).toContain("private.admin_alert_events");
    expect(migration).toContain("private.admin_alert_deliveries");
    expect(migration).toContain("private.admin_alert_stock_state");
    expect(migration).toContain("unique (event_id, channel, recipient)");
    expect(database).toContain("for update skip locked");
    expect(database).toContain("enteringLowStock");
    expect(database).toContain("pg_try_advisory_xact_lock");
    expect(service).toContain('"Idempotency-Key": `admin-alert/${delivery.id}`');
    expect(route).toContain("requireCronSecret(request)");
    expect(webhook).toContain('["MATCHED", "PAYMENT_REVIEW"]');
    expect(webhook).toContain("runAdminAlertCycle(25)");
  });
});
