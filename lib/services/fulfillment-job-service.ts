import "server-only";
import { randomUUID } from "node:crypto";
import { database, withTransaction } from "@/lib/database";
import { encryptDeliveryData } from "@/lib/security/crypto";
import { getProductProviderAdapter, type FulfillmentResult } from "@/lib/product-providers";
import { getProviderFulfillmentBlock, type ProviderFulfillmentState } from "@/lib/services/provider-fulfillment-readiness";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import { fulfillOrderFromLocalInventory } from "@/lib/services/inventory-fulfillment-service";
import type { FulfillmentJob, Order } from "@/types";
import { env } from "@/lib/env";

const MAX_ATTEMPTS = 3;

type JobOrder = Order & ProviderFulfillmentState & { provider_code: string | null };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function providerCheckpoint(job: FulfillmentJob) {
  return asRecord(asRecord(job.metadata)?.providerCheckpoint);
}

function hasPendingProviderSession(job: FulfillmentJob, order: JobOrder) {
  return ["VIOTP", "ROBOTICVN"].includes(order.provider_code ?? "")
    && providerCheckpoint(job)?.provider === order.provider_code;
}

function isInsufficientProviderBalance(errorMessage: string | undefined, rawResponse: unknown) {
  const text = `${errorMessage ?? ""} ${JSON.stringify(rawResponse ?? {})}`.toLowerCase();
  return /insufficient[_\s-]*(balance|funds)|balance[_\s-]*(is[_\s-]*)?(insufficient|too[_\s-]*low|not[_\s-]*enough)|wallet[^.]{0,30}(not[_\s-]*enough|insufficient)|số dư[^.]{0,40}(không đủ|không còn|đã hết)|không đủ[^.]{0,40}(số dư|tiền|ví)|ví[^.]{0,30}(không đủ|đã hết)/iu.test(text);
}

function readRemainingProviderBalance(rawResponse: unknown) {
  if (!rawResponse || typeof rawResponse !== "object") return null;
  const response = rawResponse as {
    balance?: unknown;
    current_balance?: unknown;
    data?: { balance?: unknown };
    owner?: { balance_after?: unknown };
    payment?: { balance?: unknown };
  };
  const value = response.current_balance ?? response.owner?.balance_after
    ?? response.data?.balance ?? response.payment?.balance ?? response.balance;
  const balance = typeof value === "number" ? value : Number(value);
  return Number.isFinite(balance) ? balance : null;
}

function readActualProviderCost(rawResponse: unknown, quantity = 1) {
  if (!rawResponse || typeof rawResponse !== "object") return null;
  const pricing = (rawResponse as { pricing?: { total_amount?: unknown; unit_price?: unknown } }).pricing;
  const viotpPrice = (rawResponse as { data?: { Price?: unknown } }).data?.Price;
  const paymentAmount = (rawResponse as { payment?: { amount?: unknown } }).payment?.amount;
  const value = pricing?.total_amount ?? (pricing?.unit_price == null ? undefined : Number(pricing.unit_price) * quantity) ?? paymentAmount ?? viotpPrice;
  const cost = typeof value === "number" ? value : Number(value);
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}

export async function createFulfillmentJobForOrder(order: Order) {
  if (order.status !== "DA_THANH_TOAN") return { ok: false, code: "ORDER_NOT_PAID", message: "Order is not paid" };
  if (order.fulfillment_type === "MANUAL") return { ok: false, code: "MANUAL_ORDER", message: "Manual orders do not create provider jobs" };
  try {
    if (order.fulfillment_type === "LOCAL_INVENTORY") {
      const [job] = await database()<FulfillmentJob[]>`
        insert into private.fulfillment_jobs (order_id, order_code, provider_code, idempotency_key, status, attempts, max_attempts, metadata)
        values (${order.id}, ${order.order_code}, 'LOCAL_INVENTORY', ${`fulfillment:${order.id}`}, 'PENDING', 0, ${MAX_ATTEMPTS}, '{}'::jsonb)
        on conflict do nothing returning *
      `;
      return job ? { ok: true, job } : { ok: true, code: "DUPLICATE", message: "Fulfillment job already exists" };
    }
    const [job] = await database()<FulfillmentJob[]>`
      insert into private.fulfillment_jobs (order_id, order_code, provider_code, idempotency_key, status, attempts, max_attempts, metadata)
      select ${order.id}, ${order.order_code}, p.code, ${`fulfillment:${order.id}`}, 'PENDING', 0, ${MAX_ATTEMPTS}, '{}'::jsonb
      from private.providers p where p.id = ${order.provider_id}
      on conflict do nothing returning *
    `;
    return job ? { ok: true, job } : { ok: true, code: "DUPLICATE", message: "Fulfillment job already exists" };
  } catch (error) {
    return { ok: false, code: "CREATE_FAILED", message: error instanceof Error ? error.message : "Could not create job" };
  }
}

async function claimNextJob(workerId: string, jobId?: string) {
  return withTransaction(async (tx) => {
    const providerFilter = env.providerFulfillmentAllowedCodes.length > 0
      ? tx`and (provider_code = 'LOCAL_INVENTORY' or provider_code in ${tx(env.providerFulfillmentAllowedCodes)})`
      : tx``;
    const enabledFilter = env.providerFulfillmentEnabled ? tx`` : tx`and provider_code = 'LOCAL_INVENTORY'`;
    const [job] = await tx<FulfillmentJob[]>`
      select * from private.fulfillment_jobs
      where (${jobId ?? null}::uuid is null or id = ${jobId ?? null})
        and (
          (status = 'PENDING' and (next_attempt_at is null or next_attempt_at <= now()))
          or (status = 'FAILED_SAFE' and next_attempt_at is not null and next_attempt_at <= now())
        )
        and attempts < max_attempts
        ${providerFilter}
        ${enabledFilter}
      order by created_at
      for update skip locked
      limit 1
    `;
    if (!job) return null;
    const [claimed] = await tx<FulfillmentJob[]>`
      update private.fulfillment_jobs set status = 'PROCESSING', locked_at = now(), locked_by = ${workerId},
        attempts = attempts + 1, updated_at = now(), last_error_code = null, last_error_safe = null
      where id = ${job.id} and status in ('PENDING', 'FAILED_SAFE')
      returning *
    `;
    return claimed ?? null;
  });
}

export async function getNextPendingFulfillmentJobs(limit = 5) {
  const sql = database();
  const providerFilter = env.providerFulfillmentAllowedCodes.length > 0
    ? sql`and (provider_code = 'LOCAL_INVENTORY' or provider_code in ${sql(env.providerFulfillmentAllowedCodes)})`
    : sql``;
  const enabledFilter = env.providerFulfillmentEnabled ? sql`` : sql`and provider_code = 'LOCAL_INVENTORY'`;
  return sql<FulfillmentJob[]>`
    select * from private.fulfillment_jobs
    where (
      (status = 'PENDING' and (next_attempt_at is null or next_attempt_at <= now()))
      or (status = 'FAILED_SAFE' and next_attempt_at <= now())
    )
    ${providerFilter}
    ${enabledFilter}
    order by created_at limit ${Math.max(1, Math.min(limit, 10))}
  `;
}

export async function recoverStaleFulfillmentLocks(minutes = 10) {
  return withTransaction(async (tx) => {
    const candidates = await tx<FulfillmentJob[]>`
      select * from private.fulfillment_jobs
      where status = 'PROCESSING'
        and locked_at < now() - (${Math.max(1, minutes)} * interval '1 minute')
      order by locked_at
      limit 100
    `;
    const recovered: FulfillmentJob[] = [];
    for (const candidate of candidates) {
      const [order] = await tx<Order[]>`
        select * from private.orders where id = ${candidate.order_id} for update
      `;
      const [job] = await tx<FulfillmentJob[]>`
        select * from private.fulfillment_jobs
        where id = ${candidate.id} and status = 'PROCESSING'
          and locked_at < now() - (${Math.max(1, minutes)} * interval '1 minute')
        for update
      `;
      if (!job) continue;
      recovered.push(job);
      await tx`
        update private.fulfillment_jobs set status = 'UNKNOWN',
          reconciliation_status = 'PENDING', reconciliation_required_at = now(),
          reconciled_at = null, reconciled_by = null, reconciliation_note = null,
          last_error_code = 'STALE_PROCESSING_LOCK',
          last_error_safe = 'Worker lock expired after request may have reached provider',
          next_attempt_at = null, locked_at = null, locked_by = null, updated_at = now()
        where id = ${job.id} and status = 'PROCESSING'
      `;
      if (order && ["DA_THANH_TOAN", "DANG_GOI_API", "DANG_XU_LY"].includes(order.status)) {
        await tx`
          update private.orders set status = 'LOI_API',
            note = 'Provider result requires reconciliation', updated_at = now()
          where id = ${order.id}
        `;
        await tx`
          insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
          values (${order.id}, ${order.order_code}, 'FULFILLMENT_RECONCILIATION_REQUIRED',
            ${order.status}, 'LOI_API', 'SYSTEM', ${tx.json({ jobId: job.id, code: "STALE_PROCESSING_LOCK" })})
        `;
        await tx`
          insert into private.audit_logs (event_type, actor_type, order_id, outcome, entity_type, entity_id, metadata)
          values ('FULFILLMENT_RECONCILIATION_REQUIRED', 'SYSTEM', ${order.id}, 'UNKNOWN',
            'FULFILLMENT_JOB', ${job.id}, ${tx.json({ code: "STALE_PROCESSING_LOCK" })})
        `;
      }
    }
    return recovered.length;
  });
}

async function loadPaidOrder(job: FulfillmentJob) {
  const [order] = await database()<JobOrder[]>`
    select o.*, p.code as provider_code,
      (p.is_active and p.archived_at is null
        and pp.is_active and pp.archived_at is null) as provider_is_active,
      p.health_status as provider_health_status, p.balance_status as provider_balance_status,
      p.circuit_open_until as provider_circuit_open_until,
      coalesce(pp.raw_data->>'api_enabled', 'true') as provider_api_enabled
    from private.orders o
    left join private.providers p on p.id = o.provider_id
    left join private.provider_products pp on pp.id = o.provider_product_id
    where o.id = ${job.order_id} limit 1
  `;
  return order ?? null;
}

async function finishSafeFailure(
  job: FulfillmentJob,
  order: JobOrder,
  code: string,
  message: string,
  requestedRetryAfterSeconds?: number,
) {
  const exhausted = job.attempts >= job.max_attempts;
  const providerRetryAfter = Number(requestedRetryAfterSeconds);
  const backoffSeconds = Number.isFinite(providerRetryAfter) && providerRetryAfter > 0
    ? Math.min(21_600, Math.ceil(providerRetryAfter))
    : Math.min(3600, 30 * 2 ** Math.max(0, job.attempts - 1));
  const nextOrderStatus = exhausted ? "LOI_API" : order.status;
  await withTransaction(async (tx) => {
    await tx`update private.orders set status = ${nextOrderStatus}, note = ${message.slice(0, 500)}, updated_at = now() where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY')`;
    await tx`
      update private.fulfillment_jobs set status = 'FAILED_SAFE', response_received_at = now(),
        last_error_code = ${code}, last_error_safe = ${message.slice(0, 500)},
        next_attempt_at = ${exhausted ? null : new Date(Date.now() + backoffSeconds * 1000)},
        locked_at = null, locked_by = null, updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    await tx`update private.providers set consecutive_failures = consecutive_failures + 1, circuit_open_until = case when consecutive_failures + 1 >= 5 then now() + interval '15 minutes' else circuit_open_until end, health_status = 'FAIL', updated_at = now() where id = ${order.provider_id}`;
    await tx`insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata) values (${order.id}, ${order.order_code}, 'FULFILLMENT_FAILED_SAFE', ${order.status}, ${nextOrderStatus}, 'WORKER', ${tx.json({ code, attempt: job.attempts, exhausted })})`;
    await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('FULFILLMENT_FAILED_SAFE', 'SYSTEM', ${order.id}, 'FAILURE', ${tx.json({ code, attempt: job.attempts })})`;
  });
  return { ok: false, status: "FAILED_SAFE", message };
}

async function finishLocalInventoryFailure(job: FulfillmentJob, order: JobOrder, error: unknown) {
  const message = error instanceof Error
    ? error.message.slice(0, 300)
    : "Local inventory delivery failed";
  const exhausted = job.attempts >= job.max_attempts;
  const backoffSeconds = Math.min(300, 15 * 2 ** Math.max(0, job.attempts - 1));
  await withTransaction(async (tx) => {
    await tx`
      update private.orders set status = ${exhausted ? "LOI_API" : order.status},
        note = ${exhausted ? "Kho nội bộ cần admin kiểm tra." : order.note}, updated_at = now()
      where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY')
    `;
    await tx`
      update private.fulfillment_jobs set status = 'FAILED_SAFE', response_received_at = now(),
        last_error_code = 'LOCAL_INVENTORY_DELIVERY_FAILED', last_error_safe = ${message},
        next_attempt_at = ${exhausted ? null : new Date(Date.now() + backoffSeconds * 1000)},
        locked_at = null, locked_by = null, updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'LOCAL_INVENTORY_FAILED_SAFE', ${order.status},
        ${exhausted ? "LOI_API" : order.status}, 'WORKER', ${tx.json({ jobId: job.id, attempt: job.attempts, exhausted })})
    `;
  });
  return { ok: false, status: "FAILED_SAFE", code: "LOCAL_INVENTORY_DELIVERY_FAILED", message };
}

async function deferForAdmin(job: FulfillmentJob, order: JobOrder, code: string, message: string) {
  const safeMessage = message.slice(0, 500) || "Kho cần admin xử lý đơn hàng.";
  await withTransaction(async (tx) => {
    await tx`
      update private.orders set status = 'CHO_XU_LY_THU_CONG', note = ${safeMessage}, updated_at = now()
      where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY')
    `;
    await tx`
      update private.fulfillment_jobs set status = 'CANCELLED', response_received_at = now(),
        last_error_code = ${code}, last_error_safe = ${safeMessage},
        next_attempt_at = null, locked_at = null, locked_by = null, updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    if (code === "INSUFFICIENT_PROVIDER_BALANCE" || code === "WALLET_LOW") {
      await tx`
        update private.providers set balance_status = 'LOW', updated_at = now()
        where id = ${order.provider_id}
      `;
    }
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'FULFILLMENT_DEFERRED_ADMIN', ${order.status}, 'CHO_XU_LY_THU_CONG', 'WORKER', ${tx.json({ jobId: job.id, code })})
    `;
    await tx`
      insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata)
      values ('FULFILLMENT_DEFERRED_ADMIN', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ jobId: job.id, code })})
    `;
  });
  return { ok: false, status: "WAITING_FOR_ADMIN", code, message: safeMessage };
}

type UnknownProviderContext = {
  providerOrderId?: string | null;
  providerReportedSuccess?: boolean;
  responseReceived?: boolean;
};

async function finishUnknown(
  job: FulfillmentJob,
  order: JobOrder,
  error: unknown,
  context: UnknownProviderContext = {},
) {
  const safeMessage = error instanceof Error ? error.message.slice(0, 300) : "Provider result is unknown";
  await withTransaction(async (tx) => {
    await tx`update private.orders set status = 'LOI_API', note = 'Provider result requires reconciliation', updated_at = now() where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY')`;
    await tx`
      update private.fulfillment_jobs set status = 'UNKNOWN', last_error_code = 'AMBIGUOUS_PROVIDER_RESULT',
        last_error_safe = ${safeMessage}, provider_order_id = coalesce(${context.providerOrderId ?? null}, provider_order_id),
        response_received_at = case when ${context.responseReceived === true} then coalesce(response_received_at, now()) else response_received_at end,
        reconciliation_status = 'PENDING', reconciliation_required_at = coalesce(reconciliation_required_at, now()),
        reconciled_at = null, reconciled_by = null, reconciliation_note = null,
        next_attempt_at = null, locked_at = null, locked_by = null,
        metadata = coalesce(metadata, '{}'::jsonb) || ${tx.json({
          providerResponseReceived: context.responseReceived === true,
          providerReportedSuccess: context.providerReportedSuccess === true,
        })}, updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    await tx`update private.providers set consecutive_failures = consecutive_failures + 1, circuit_open_until = case when consecutive_failures + 1 >= 5 then now() + interval '15 minutes' else circuit_open_until end, health_status = 'FAIL', updated_at = now() where id = ${order.provider_id}`;
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'FULFILLMENT_RECONCILIATION_REQUIRED', ${order.status}, 'LOI_API', 'SYSTEM',
        ${tx.json({ attempt: job.attempts, jobId: job.id, providerOrderId: context.providerOrderId ?? null })})
    `;
    await tx`
      insert into private.audit_logs (event_type, actor_type, order_id, outcome, entity_type, entity_id, metadata)
      values ('FULFILLMENT_RECONCILIATION_REQUIRED', 'SYSTEM', ${order.id}, 'UNKNOWN', 'FULFILLMENT_JOB', ${job.id},
        ${tx.json({ attempt: job.attempts, providerResponseReceived: context.responseReceived === true })})
    `;
  });
  return { ok: false, status: "UNKNOWN", message: "Provider result is unknown; automatic retry is disabled" };
}

async function continuePendingProviderSession(
  job: FulfillmentJob,
  order: JobOrder,
  result: FulfillmentResult,
  remainingBalance: number | null,
) {
  if (!result.pending) {
    throw new Error("Pending provider result is missing its checkpoint");
  }

  const retryAfterSeconds = Math.max(
    3,
    Math.min(60, Math.round(result.pending.retryAfterSeconds)),
  );
  const encrypted = encryptDeliveryData(result.pending.progressData);
  const firstProgress = !providerCheckpoint(job);
  const isRoboticvn = order.provider_code === "ROBOTICVN";
  const pendingNote = isRoboticvn ? "RoboticVN đã nhận đơn, đang chờ giao tài khoản" : "Đang chờ OTP từ SIM Việt Nam";
  const pendingEvent = isRoboticvn ? "PROVIDER_ORDER_ACCEPTED" : "VIOTP_NUMBER_RENTED";
  const metadata = {
    ...(job.metadata ?? {}),
    providerCheckpoint: result.pending.checkpoint,
    providerState: isRoboticvn ? "WAITING_FOR_DELIVERY" : "WAITING_FOR_OTP",
  };

  await withTransaction(async (tx) => {
    const [updated] = await tx<Order[]>`
      update private.orders set status = 'DANG_XU_LY',
        delivery_ciphertext = ${encrypted.ciphertext}, delivery_iv = ${encrypted.iv},
        delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
        note = ${pendingNote}, updated_at = now()
      where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY')
      returning *
    `;
    if (!updated) throw new Error("Order changed before provider progress commit");

    await tx`
      update private.fulfillment_jobs set status = 'PENDING',
        attempts = greatest(attempts - 1, 0),
        provider_order_id = ${result.providerOrderId ?? null},
        response_received_at = now(), next_attempt_at = now() + (${retryAfterSeconds} * interval '1 second'),
        metadata = ${tx.json(JSON.parse(JSON.stringify(metadata)))}, locked_at = null, locked_by = null, updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    await tx`
      update private.providers set consecutive_failures = 0, circuit_open_until = null,
        health_status = 'OK',
        balance_status = ${remainingBalance === null ? "OK" : remainingBalance > 0 ? "OK" : "LOW"},
        updated_at = now()
      where id = ${order.provider_id}
    `;

    if (firstProgress) {
      await tx`
        insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
        values (${order.id}, ${order.order_code}, ${pendingEvent}, ${order.status}, 'DANG_XU_LY', 'WORKER', ${tx.json({ providerOrderId: result.providerOrderId ?? null })})
      `;
      await tx`
        insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata)
        values (${pendingEvent}, 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ jobId: job.id })})
      `;
    }
  });

  return {
    ok: true,
    status: "PENDING_PROVIDER",
    message: isRoboticvn ? pendingNote : "Đã cấp số Việt Nam và đang chờ OTP",
  };
}

export async function processFulfillmentJob(jobId?: string, actor = "WORKER") {
  const workerId = `${actor}:${randomUUID()}`;
  const job = await claimNextJob(workerId, jobId);
  if (!job) return { ok: false, code: "NO_CLAIMABLE_JOB", message: "No claimable fulfillment job" };
  const order = await loadPaidOrder(job);
  if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Order not found" };
  if (order.status === "DA_GIAO_HANG") {
    await database()`update private.fulfillment_jobs set status = 'SUCCESS', locked_at = null, locked_by = null, updated_at = now() where id = ${job.id}`;
    return { ok: true, status: "SUCCESS", message: "Order was already delivered" };
  }
  if (order.fulfillment_type === "LOCAL_INVENTORY") {
    try {
      return await fulfillOrderFromLocalInventory({ job, orderId: order.id, actor });
    } catch (error) {
      return finishLocalInventoryFailure(job, order, error);
    }
  }
  if (!env.providerFulfillmentEnabled) {
    return finishSafeFailure(job, order, "FULFILLMENT_DISABLED", "Provider fulfillment kill switch is disabled");
  }
  if (order.fulfillment_type === "MANUAL" || order.provider_code === "OWN_STORE") {
    await withTransaction(async (tx) => {
      await tx`
        update private.orders set status = 'CHO_XU_LY_THU_CONG', updated_at = now()
        where id = ${order.id} and status = 'DA_THANH_TOAN'
      `;
      await tx`
        update private.fulfillment_jobs set status = 'CANCELLED', last_error_code = 'MANUAL_ORDER',
          last_error_safe = 'Manual orders never call provider APIs', locked_at = null, locked_by = null, updated_at = now()
        where id = ${job.id}
      `;
      await tx`
        insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata)
        values ('MANUAL_JOB_BLOCKED', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ jobId: job.id })})
      `;
    });
    return { ok: false, code: "MANUAL_ORDER", message: "Manual order moved to the admin delivery queue" };
  }
  if (order.status !== "DA_THANH_TOAN" && !(order.status === "DANG_XU_LY" && hasPendingProviderSession(job, order))) {
    await database()`update private.fulfillment_jobs set status = 'CANCELLED', last_error_code = 'ORDER_NOT_PAID', last_error_safe = 'Order is not in paid state', locked_at = null, locked_by = null, updated_at = now() where id = ${job.id}`;
    return { ok: false, code: "ORDER_NOT_PAID", message: "Order is not in paid state" };
  }
  if (!order.provider_code || !order.shop_product_id || !order.provider_product_id) return finishSafeFailure(job, order, "INVALID_SNAPSHOT", "Order provider snapshot is incomplete");

  // Wallet state is cached. Let the idempotent provider request verify the
  // live balance so topping up can recover without a manual status refresh.
  const readinessBlock = getProviderFulfillmentBlock(order, { ignoreWalletLow: true });
  if (readinessBlock) {
    return deferForAdmin(job, order, readinessBlock.code, readinessBlock.message);
  }

  const requestStarted = await withTransaction(async (tx) => {
    const [startedOrder] = await tx<Order[]>`
      update private.orders set status = 'DANG_GOI_API', updated_at = now()
      where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_XU_LY')
      returning *
    `;
    if (!startedOrder) {
      await tx`
        update private.fulfillment_jobs set status = 'CANCELLED',
          last_error_code = 'ORDER_CHANGED_BEFORE_PROVIDER_CALL',
          last_error_safe = 'Order changed before the provider request started',
          locked_at = null, locked_by = null, updated_at = now()
        where id = ${job.id} and status = 'PROCESSING'
      `;
      return false;
    }
    await tx`
      update private.fulfillment_jobs set request_started_at = now(), updated_at = now()
      where id = ${job.id} and status = 'PROCESSING'
    `;
    await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('FULFILLMENT_STARTED', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ attempt: job.attempts, worker: actor })})`;
    return true;
  });
  if (!requestStarted) {
    return { ok: false, code: "ORDER_CHANGED_BEFORE_PROVIDER_CALL", message: "Order changed before the provider request started" };
  }
  const unknownContext: UnknownProviderContext = {};
  try {
    const adapter = getProductProviderAdapter(order.provider_code);
    const result = await adapter.fulfillOrder({
      quantity: order.quantity ?? 1,
      orderId: order.id, orderCode: order.order_code, shopProductId: order.shop_product_id,
      providerProductId: order.provider_product_id, providerCode: order.provider_code,
      externalProductId: order.external_product_id, productName: order.product_name,
      sellPrice: Number(order.sell_price) / (order.quantity ?? 1), costPrice: Number(order.cost_price) / (order.quantity ?? 1),
      customerName: order.customer_name, customerContact: order.customer_contact,
      idempotencyKey: job.idempotency_key,
      checkpoint: providerCheckpoint(job),
    });
    unknownContext.providerOrderId = result.providerOrderId ?? null;
    unknownContext.providerReportedSuccess = result.success;
    unknownContext.responseReceived = true;
    const remainingBalance = readRemainingProviderBalance(result.rawResponse);
    const quantity = order.quantity ?? 1;
    const actualProviderCost = readActualProviderCost(result.rawResponse, quantity);
    if (actualProviderCost !== null) {
      await database()`
        update private.provider_products set cost_price = ${actualProviderCost / quantity}, updated_at = now()
        where id = ${order.provider_product_id}
          and cost_price is distinct from ${actualProviderCost / quantity}
      `;
    }
    if (result.pending) {
      return continuePendingProviderSession(job, order, result, remainingBalance);
    }
    if (!result.success || !result.deliveryData) {
      if (remainingBalance !== null) {
        await database()`update private.providers set balance_status = ${remainingBalance > 0 ? "OK" : "LOW"}, updated_at = now() where id = ${order.provider_id}`;
      }
      if (result.errorCode === "INSUFFICIENT_PROVIDER_BALANCE" || isInsufficientProviderBalance(result.errorMessage, result.rawResponse)) {
        return deferForAdmin(job, order, "INSUFFICIENT_PROVIDER_BALANCE", result.errorMessage ?? "Ví kho không đủ; cần admin xử lý.");
      }
      if (result.errorCode === "VIOTP_SESSION_EXPIRED" || result.errorCode === "ROBOTICVN_DELIVERY_DELAY") {
        return deferForAdmin(job, order, result.errorCode, result.errorMessage ?? "Phiên thuê SIM đã hết hạn; cần admin xử lý.");
      }
      return finishSafeFailure(
        job,
        order,
        result.errorCode ?? "PROVIDER_REJECTED",
        result.errorMessage ?? "Provider rejected the order",
        result.retryAfterSeconds,
      );
    }
    const units = result.deliveryData.content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const deliveryData = quantity > 1 && units.length === quantity
      ? { ...result.deliveryData, quantity, items: units.map((content) => ({ content })) }
      : result.deliveryData;
    const encrypted = encryptDeliveryData(deliveryData);
    if (quantity > 1 && units.length !== quantity) {
      // Preserve received goods for admin reconciliation; never retry a purchase
      // reported successful or mark a partial bundle as completely delivered.
      await database()`update private.orders set delivery_ciphertext = ${encrypted.ciphertext},
        delivery_iv = ${encrypted.iv}, delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion}
        where id = ${order.id}`;
      throw new Error("PROVIDER_DELIVERY_QUANTITY_MISMATCH");
    }
    await withTransaction(async (tx) => {
      const [updated] = await tx<Order[]>`
        update private.orders set status = 'DA_GIAO_HANG', delivery_ciphertext = ${encrypted.ciphertext},
          delivery_iv = ${encrypted.iv}, delivery_auth_tag = ${encrypted.authTag}, delivery_key_version = ${encrypted.keyVersion},
          cost_price = ${actualProviderCost ?? Number(order.cost_price)}, api_result = null, note = null, updated_at = now()
        where id = ${order.id} and status in ('DA_THANH_TOAN', 'DANG_GOI_API', 'DANG_XU_LY') returning *
      `;
      if (!updated) throw new Error("Order changed before delivery commit");
      await tx`update private.fulfillment_jobs set status = 'SUCCESS', provider_order_id = ${result.providerOrderId ?? null}, response_received_at = now(), locked_at = null, locked_by = null, updated_at = now() where id = ${job.id} and status = 'PROCESSING'`;
      await tx`update private.providers set consecutive_failures = 0, circuit_open_until = null, health_status = 'OK',
        balance_status = ${remainingBalance === null ? "OK" : remainingBalance > 0 ? "OK" : "LOW"}, updated_at = now()
        where id = ${order.provider_id}`;
      await createOriginalFulfillmentRecord(tx, {
        orderId: order.id,
        providerOrderId: result.providerOrderId ?? null,
        metadata: { fulfillmentJobId: job.id, source: "PROVIDER_API" },
      });
      await tx`insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata) values (${order.id}, ${order.order_code}, 'FULFILLMENT_SUCCESS', ${order.status}, 'DA_GIAO_HANG', ${actor}, ${tx.json({ providerOrderId: result.providerOrderId ?? null })})`;
      await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('FULFILLMENT_SUCCESS', 'SYSTEM', ${order.id}, 'SUCCESS', ${tx.json({ providerOrderId: result.providerOrderId ?? null })})`;
    });
    return { ok: true, status: "SUCCESS", message: "Order delivered" };
  } catch (error) {
    return finishUnknown(job, order, error, unknownContext);
  }
}

export async function retryFulfillmentJob(orderCode: string, actor = "ADMIN") {
  return withTransaction(async (tx) => {
    const [order] = await tx<(Order & ProviderFulfillmentState)[]>`
      select o.*, p.code as provider_code,
        (p.is_active and p.archived_at is null
          and pp.is_active and pp.archived_at is null) as provider_is_active,
        p.health_status as provider_health_status, p.balance_status as provider_balance_status,
        p.circuit_open_until as provider_circuit_open_until,
        coalesce(pp.raw_data->>'api_enabled', 'true') as provider_api_enabled
      from private.orders o
      left join private.providers p on p.id = o.provider_id
      left join private.provider_products pp on pp.id = o.provider_product_id
      where o.order_code = ${orderCode}
      for update of o
    `;
    if (!order) return { ok: false, code: "ORDER_NOT_FOUND", message: "Order not found" };
    if (order.payment_review_required) return { ok: false, code: "PAYMENT_REVIEW_REQUIRED", message: "Đơn có khoản tiền bất thường đang chờ đối soát; không được giao thêm hàng." };
    if (order.status === "DA_GIAO_HANG") return { ok: false, code: "ALREADY_DELIVERED", message: "Delivered orders cannot be retried" };
    const isLocalInventory = order.fulfillment_type === "LOCAL_INVENTORY";
    if (!isLocalInventory && (order.fulfillment_type === "MANUAL" || order.provider_code === "OWN_STORE")) {
      return { ok: false, code: "MANUAL_ORDER", message: "Đơn này chỉ giao thủ công." };
    }
    if (order.payment_status !== "PAID" || !order.paid_at) return { ok: false, code: "ORDER_NOT_PAID", message: "Payment is not confirmed" };
    if (!isLocalInventory) {
      const fulfillmentBlock = getProviderFulfillmentBlock(order, { ignoreWalletLow: true });
      if (fulfillmentBlock) {
        return { ok: false, code: fulfillmentBlock.code, message: fulfillmentBlock.message };
      }
    }

    let [job] = await tx<FulfillmentJob[]>`
      select * from private.fulfillment_jobs where order_id = ${order.id}
      order by created_at desc limit 1 for update
    `;
    if (job?.status === "UNKNOWN") return { ok: false, code: "ADMIN_REVIEW_REQUIRED", message: "Kết quả từ kho chưa rõ; phải hoàn tất đối soát trước khi thử lại hoặc giao hàng." };
    if (job?.status === "SUCCESS") return { ok: false, code: "ADMIN_REVIEW_REQUIRED", message: "Job đã thành công nhưng đơn chưa hoàn tất; cần đối soát." };
    if (job && (job.status === "PENDING" || job.status === "PROCESSING")) {
      return { ok: true, code: "ALREADY_QUEUED", message: "Đơn đã nằm trong hàng chờ giao tự động." };
    }
    if (job && job.attempts >= job.max_attempts) return { ok: false, code: "MAX_ATTEMPTS", message: "Đã hết số lần thử; hãy giao thủ công." };

    if (!job) {
      const providerCode = isLocalInventory ? "LOCAL_INVENTORY" : order.provider_code ?? "";
      [job] = await tx<FulfillmentJob[]>`
        insert into private.fulfillment_jobs (order_id, order_code, provider_code, idempotency_key, status, attempts, max_attempts, metadata)
        values (${order.id}, ${order.order_code}, ${providerCode}, ${`fulfillment:${order.id}`}, 'PENDING', 0, ${MAX_ATTEMPTS}, ${tx.json({ queuedBy: actor })})
        on conflict do nothing returning *
      `;
      if (!job) return { ok: false, code: "CREATE_FAILED", message: "Không thể tạo hàng chờ giao tự động." };
    } else {
      await tx`
        update private.fulfillment_jobs set status = 'PENDING', next_attempt_at = now(),
          locked_at = null, locked_by = null, last_error_code = null, last_error_safe = null, updated_at = now()
        where id = ${job.id} and status in ('FAILED_SAFE', 'CANCELLED')
      `;
    }

    await tx`update private.orders set status = 'DA_THANH_TOAN', note = null, updated_at = now() where id = ${order.id}`;
    await tx`
      insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
      values (${order.id}, ${order.order_code}, 'ADMIN_FULFILLMENT_QUEUED', ${order.status}, 'DA_THANH_TOAN', 'ADMIN', ${tx.json({ actor, jobId: job.id })})
    `;
    await tx`insert into private.audit_logs (event_type, actor_type, order_id, outcome, metadata) values ('ADMIN_FULFILLMENT_RETRY', 'ADMIN', ${order.id}, 'SUCCESS', ${tx.json({ actor, attempt: job.attempts + 1 })})`;
    return { ok: true, code: "RETRY_QUEUED", message: "Đã đưa đơn vào hàng chờ giao tự động." };
  });
}
