import postgres from "postgres";

const providerFulfillmentEnabled = process.env.PROVIDER_FULFILLMENT_ENABLED === "true";
const secret = process.env.CRON_SECRET ?? "";
const databaseUrl = process.env.DATABASE_URL ?? "";
const allowedProviders = (process.env.PROVIDER_FULFILLMENT_ALLOWED_CODES ?? "")
  .split(",")
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean);
const portIndex = process.argv.findIndex((value) => value === "--port");
const port = portIndex >= 0 ? Number(process.argv[portIndex + 1]) : 3000;

if (!secret) {
  console.error("Local background worker requires CRON_SECRET.");
  process.exit(1);
}
if (!databaseUrl) {
  console.error("Local background worker requires DATABASE_URL.");
  process.exit(1);
}

const fulfillmentEndpoint = `http://127.0.0.1:${port}/api/cron/process-fulfillment-jobs`;
const expirationEndpoint = `http://127.0.0.1:${port}/api/cron/expire-order-holds`;
const notificationEndpoint = `http://127.0.0.1:${port}/api/cron/telegram-notifications`;
const adminAlertEndpoint = `http://127.0.0.1:${port}/api/cron/admin-alerts`;
const paymentReconciliationEndpoint = `http://127.0.0.1:${port}/api/cron/reconcile-telegram-payments`;
const productPromotionEndpoint = `http://127.0.0.1:${port}/api/cron/telegram-product-promotions`;
const paymentReconciliationIntervalMs = 5_000;
const expirationIntervalMs = 5_000;
const adminAlertIntervalMs = 30_000;
// Polling is intentionally more frequent than the public promotion cadence.
// The cron route assigns deterministic half-hour/hour slots and the database
// dedupe key guarantees the requested 2 -> 1 -> 2 notifications per three hours.
const configuredPromotionPollSeconds = Number(process.env.TELEGRAM_PRODUCT_PROMOTION_POLL_SECONDS ?? "120");
const productPromotionIntervalMs = Math.max(
  60_000,
  Math.min(900_000, Number.isFinite(configuredPromotionPollSeconds)
    ? Math.floor(configuredPromotionPollSeconds * 1000)
    : 120_000),
);
const database = postgres(databaseUrl, {
  connect_timeout: 10,
  idle_timeout: 20,
  max: 1,
  prepare: false,
});
let running = false;
let stopped = false;
let lastPrecheckWarningAt = 0;
let databaseRetryAfter = 0;
let lastPaymentReconciliationAt = 0;
let lastExpirationAt = 0;
let lastAdminAlertAt = 0;
let lastProductPromotionAt = 0;

function errorSummary(error) {
  const cause = error instanceof Error && "cause" in error ? error.cause : undefined;
  const code = typeof cause?.code === "string"
    ? cause.code
    : typeof error?.code === "string"
      ? error.code
      : error instanceof Error
        ? error.message
        : "UNKNOWN_ERROR";
  const message = error instanceof Error ? error.message : String(error ?? "");
  return { code, message };
}

async function pendingWork() {
  const providerFilter = !providerFulfillmentEnabled
    ? database`and provider_code = 'LOCAL_INVENTORY'`
    : allowedProviders.length > 0
      ? database`and (provider_code = 'LOCAL_INVENTORY' or provider_code in ${database(allowedProviders)})`
      : database``;
  const [row] = await database`
    select
      exists (
        select 1 from private.fulfillment_jobs
        where (
          (status = 'PENDING' and (next_attempt_at is null or next_attempt_at <= now()))
          or (status = 'FAILED_SAFE' and next_attempt_at <= now())
        )
          and attempts < max_attempts
          ${providerFilter}
      ) as fulfillment,
      exists (
        select 1 from private.notification_deliveries
        where (
          status in ('PENDING', 'RETRY') and next_attempt_at <= now()
        ) or (
          status = 'PROCESSING' and locked_at < now() - interval '10 minutes'
        )
      ) as notification,
      exists (
        select 1
        from private.orders target_order
        join private.telegram_order_links telegram_link on telegram_link.order_id = target_order.id
        where target_order.status = 'CHO_THANH_TOAN'
          and target_order.payment_status = 'PENDING'
          and target_order.payos_order_code is not null
          and (
            target_order.created_at >= now() - interval '2 hours'
            or target_order.payment_expires_at <= now()
          )
      ) as payment
      , exists (
        select 1 from private.orders target_order
        where target_order.status = 'CHO_THANH_TOAN'
          and target_order.payment_status = 'PENDING'
          and target_order.payment_expires_at is not null
          and target_order.payment_expires_at <= now()
      ) as expiration
  `;
  return {
    fulfillment: row?.fulfillment === true,
    notification: row?.notification === true,
    payment: row?.payment === true,
    expiration: row?.expiration === true,
  };
}

async function postWorker(endpoint) {
  const response = await fetch(endpoint, {
    headers: { authorization: `Bearer ${secret}` },
    method: "POST",
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  return payload;
}

async function tick() {
  if (running || stopped) return;
  if (Date.now() < databaseRetryAfter) return;
  running = true;
  try {
    let pending;
    try {
      pending = await pendingWork();
    } catch (error) {
      // Every endpoint below needs the same database. Calling all of them while
      // the pooler is unavailable only creates a retry storm and noisy 500s.
      const { code, message } = errorSummary(error);
      const tenantMissing = /tenant\/user .* not found/i.test(message);
      const retryDelayMs = tenantMissing ? 5 * 60_000 : 30_000;
      databaseRetryAfter = Date.now() + retryDelayMs;
      if (Date.now() - lastPrecheckWarningAt > retryDelayMs) {
        lastPrecheckWarningAt = Date.now();
        console.error(
          tenantMissing
            ? "Local worker paused: Supabase rejected the DATABASE_URL tenant/user. Refresh the pooler URL and runtime login."
            : `Local worker paused for 30 seconds because the database is unavailable (${code}).`,
        );
      }
      return;
    }

    if (process.env.TELEGRAM_PRODUCT_PROMOTIONS_ENABLED !== "false"
      && Date.now() - lastProductPromotionAt >= productPromotionIntervalMs) {
      try {
        const payload = await postWorker(productPromotionEndpoint);
        lastProductPromotionAt = Date.now();
        if (payload.queued) {
          console.log(`Telegram promoted one product to ${Number(payload.recipientCount) || 0} recipient(s).`);
        }
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Telegram product promotion failed (${code}).`);
      }
    }

    if (process.env.ADMIN_ALERTS_ENABLED !== "false"
      && Date.now() - lastAdminAlertAt >= adminAlertIntervalMs) {
      lastAdminAlertAt = Date.now();
      try {
        const payload = await postWorker(adminAlertEndpoint);
        if (Number(payload.eventsCreated) > 0 || Number(payload.sent) > 0) {
          console.log(`Admin alerts created ${Number(payload.eventsCreated) || 0} event(s) and sent ${Number(payload.sent) || 0} delivery item(s).`);
        }
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Admin alert worker failed (${code}).`);
      }
    }

    if (pending.payment && Date.now() - lastPaymentReconciliationAt >= paymentReconciliationIntervalMs) {
      lastPaymentReconciliationAt = Date.now();
      try {
        const payload = await postWorker(paymentReconciliationEndpoint);
        if (Number(payload.matched) > 0) {
          pending.fulfillment = true;
          console.log(`Telegram payment fallback matched ${payload.matched} paid order(s).`);
        }
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Telegram payment reconciliation failed (${code}).`);
      }
    }
    if (pending.expiration && Date.now() - lastExpirationAt >= expirationIntervalMs) {
      lastExpirationAt = Date.now();
      try {
        const payload = await postWorker(expirationEndpoint);
        if (Number(payload.expired) > 0) {
          console.log(`Released ${payload.expired} expired order hold(s).`);
        }
        if (Number(payload.matched) > 0) pending.fulfillment = true;
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Order hold expiration failed (${code}).`);
      }
    }
    if (pending.fulfillment) {
      try {
        const payload = await postWorker(fulfillmentEndpoint);
        if (Number(payload.processed) > 0) {
          const succeeded = Array.isArray(payload.results)
            ? payload.results.filter((entry) => entry?.result?.ok).length
            : 0;
          console.log(`Local fulfillment worker processed ${payload.processed} job(s), ${succeeded} succeeded.`);
        }
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Local fulfillment endpoint failed (${code}).`);
      }
    }
    if (pending.notification) {
      try {
        const payload = await postWorker(notificationEndpoint);
        if (Number(payload.processed) > 0) {
          console.log(`Telegram notification worker processed ${payload.processed} delivery item(s).`);
        }
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
        if (code !== "ECONNREFUSED") console.error(`Telegram notification endpoint failed (${code}).`);
      }
    }
  } catch (error) {
    const code = error instanceof Error && "cause" in error
      ? error.cause?.code
      : error instanceof Error ? error.message : undefined;
    if (code !== "ECONNREFUSED") {
      console.error(`Local background worker check failed${code ? ` (${code})` : ""}.`);
    }
  } finally {
    running = false;
  }
}

const timer = setInterval(tick, 3_000);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopped = true;
    clearInterval(timer);
    void database.end({ timeout: 1 }).finally(() => process.exit(0));
  });
}

void tick();
