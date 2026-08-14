import "server-only";

import { database, withTransaction } from "@/lib/database";
import {
  findVoucherByNormalizedCode,
  getVoucherUsage,
  insertVoucherReservation,
  linkVoucherReservationToOrder,
  lockVoucherByNormalizedCode,
  lockVoucherRedemption,
  lockVoucherRedemptionByOrderId,
  markVoucherRedemptionRedeemed,
  markVoucherRedemptionReleased,
} from "@/lib/db/vouchers";
import type { DatabaseTransaction } from "@/lib/database";
import { privacyHash } from "@/lib/security/audit";
import type {
  Voucher,
  VoucherErrorCode,
  VoucherPricingResult,
  VoucherReservationResult,
  VoucherRedemptionStatus,
  VoucherTransitionResult,
  VoucherUsageSnapshot,
  VoucherValidationResult,
} from "@/types";

const CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/;
const IDENTITY_HASH_PATTERN = /^[0-9a-f]{64}$/;
const PERCENT_SCALE = 10_000;
const PERCENT_DENOMINATOR = 100 * PERCENT_SCALE;

export function normalizeVoucherCode(value: string) {
  const normalized = value.trim().toUpperCase();
  return CODE_PATTERN.test(normalized) ? normalized : null;
}

export function voucherIdentityHash(value: string | null | undefined) {
  return privacyHash(value?.trim() || null);
}

export function resolveVoucherTransition(
  status: VoucherRedemptionStatus,
  action: "REDEEM" | "RELEASE",
) {
  if (action === "REDEEM") {
    if (status === "REDEEMED") return "IDEMPOTENT" as const;
    if (status === "RELEASED") return "RESERVATION_RELEASED" as const;
    return "APPLY" as const;
  }
  if (status === "RELEASED") return "IDEMPOTENT" as const;
  if (status === "REDEEMED") return "RESERVATION_REDEEMED" as const;
  return "APPLY" as const;
}

function validMoney(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

function scaledPercent(value: number) {
  if (!Number.isFinite(value)) return null;
  const fixed = value.toFixed(4);
  const [whole, fraction = ""] = fixed.split(".");
  return Number(whole) * PERCENT_SCALE + Number(fraction.padEnd(4, "0"));
}

function voucherConfigurationError(voucher: Voucher) {
  const normalized = normalizeVoucherCode(voucher.code_normalized);
  if (!normalized || normalized !== voucher.code_normalized) return true;
  if (!validMoney(voucher.min_order_amount)) return true;
  if (voucher.discount_type !== "FIXED" && voucher.discount_type !== "PERCENT")
    return true;
  if (
    voucher.max_discount_amount !== null &&
    !validMoney(voucher.max_discount_amount)
  )
    return true;
  if (
    voucher.usage_limit_total !== null &&
    (!Number.isInteger(voucher.usage_limit_total) ||
      voucher.usage_limit_total <= 0)
  )
    return true;
  if (
    voucher.usage_limit_per_customer !== null &&
    (!Number.isInteger(voucher.usage_limit_per_customer) ||
      voucher.usage_limit_per_customer <= 0)
  )
    return true;
  if (
    voucher.discount_type === "FIXED" &&
    (!Number.isSafeInteger(voucher.discount_value) ||
      voucher.discount_value <= 0)
  )
    return true;
  if (
    voucher.discount_type === "PERCENT" &&
    (!Number.isFinite(voucher.discount_value) ||
      voucher.discount_value <= 0 ||
      voucher.discount_value > 100)
  )
    return true;
  const startsAt = voucher.starts_at ? Date.parse(voucher.starts_at) : null;
  const endsAt = voucher.ends_at ? Date.parse(voucher.ends_at) : null;
  if (startsAt !== null && Number.isNaN(startsAt)) return true;
  if (endsAt !== null && Number.isNaN(endsAt)) return true;
  return startsAt !== null && endsAt !== null && endsAt <= startsAt;
}

export function calculateVoucherDiscount(input: {
  subtotal: number;
  discountType: Voucher["discount_type"];
  discountValue: number;
  maxDiscountAmount: number | null;
}): VoucherPricingResult {
  if (!validMoney(input.subtotal)) throw new TypeError("Invalid voucher subtotal");
  let discount: number;
  if (input.discountType === "FIXED") {
    if (!Number.isSafeInteger(input.discountValue) || input.discountValue <= 0)
      throw new TypeError("Invalid fixed voucher discount");
    discount = input.discountValue;
  } else {
    const percent = scaledPercent(input.discountValue);
    if (percent === null || percent <= 0 || percent > PERCENT_DENOMINATOR)
      throw new TypeError("Invalid percent voucher discount");

    // Split the subtotal before multiplying so every intermediate remains a
    // safe integer while preserving half-up rounding to whole VND.
    const quotient = Math.floor(input.subtotal / PERCENT_DENOMINATOR);
    const remainder = input.subtotal % PERCENT_DENOMINATOR;
    discount =
      quotient * percent +
      Math.floor(
        (remainder * percent + PERCENT_DENOMINATOR / 2) /
          PERCENT_DENOMINATOR,
      );
  }
  if (input.maxDiscountAmount !== null) {
    if (!validMoney(input.maxDiscountAmount))
      throw new TypeError("Invalid voucher discount cap");
    discount = discount < input.maxDiscountAmount
      ? discount
      : input.maxDiscountAmount;
  }
  discount = discount < input.subtotal ? discount : input.subtotal;
  const discountAmount = discount;
  return {
    subtotal: input.subtotal,
    discountAmount,
    finalAmount: input.subtotal - discountAmount,
  };
}

function invalidResult(
  subtotal: number,
  voucher: Voucher | null,
  errorCode: VoucherErrorCode,
): VoucherValidationResult {
  return {
    valid: false,
    voucher,
    subtotal: validMoney(subtotal) ? subtotal : 0,
    discountAmount: 0,
    finalAmount: validMoney(subtotal) ? subtotal : 0,
    errorCode,
  };
}

export function validateVoucherSnapshot(input: {
  voucher: Voucher | null;
  subtotal: number;
  usage?: VoucherUsageSnapshot;
  customerId?: string | null;
  identityHash?: string | null;
  now?: Date;
}): VoucherValidationResult {
  const { voucher, subtotal } = input;
  if (!voucher) return invalidResult(subtotal, null, "NOT_FOUND");
  if (!validMoney(subtotal) || voucherConfigurationError(voucher))
    return invalidResult(subtotal, voucher, "INVALID_CONFIGURATION");
  if (!voucher.is_active) return invalidResult(subtotal, voucher, "DISABLED");

  const now = (input.now ?? new Date()).getTime();
  if (voucher.starts_at && now < Date.parse(voucher.starts_at))
    return invalidResult(subtotal, voucher, "NOT_STARTED");
  if (voucher.ends_at && now >= Date.parse(voucher.ends_at))
    return invalidResult(subtotal, voucher, "EXPIRED");
  if (subtotal < voucher.min_order_amount)
    return invalidResult(subtotal, voucher, "MIN_ORDER_NOT_MET");

  const usage = input.usage ?? { totalUsage: 0, customerUsage: 0 };
  if (
    voucher.usage_limit_total !== null &&
    usage.totalUsage >= voucher.usage_limit_total
  )
    return invalidResult(subtotal, voucher, "TOTAL_LIMIT_REACHED");
  if (voucher.usage_limit_per_customer !== null) {
    const hasCustomer = Boolean(input.customerId);
    const hasGuestIdentity = Boolean(
      input.identityHash && IDENTITY_HASH_PATTERN.test(input.identityHash),
    );
    if (!hasCustomer && !hasGuestIdentity)
      return invalidResult(subtotal, voucher, "CUSTOMER_IDENTITY_REQUIRED");
    if (usage.customerUsage >= voucher.usage_limit_per_customer)
      return invalidResult(subtotal, voucher, "CUSTOMER_LIMIT_REACHED");
  }

  const pricing = calculateVoucherDiscount({
    subtotal,
    discountType: voucher.discount_type,
    discountValue: voucher.discount_value,
    maxDiscountAmount: voucher.max_discount_amount,
  });
  return { valid: true, voucher, ...pricing, errorCode: null };
}

export async function validateVoucher(input: {
  code: string;
  subtotal: number;
  customerId?: string | null;
  identityHash?: string | null;
  now?: Date;
}) {
  const normalized = normalizeVoucherCode(input.code);
  if (!normalized) return invalidResult(input.subtotal, null, "NOT_FOUND");
  const voucher = await findVoucherByNormalizedCode(normalized);
  if (!voucher) return invalidResult(input.subtotal, null, "NOT_FOUND");
  const usage = await getVoucherUsage(
    database(),
    {
      voucherId: voucher.id,
      customerId: input.customerId,
      identityHash: input.identityHash,
    },
  );
  return validateVoucherSnapshot({ ...input, voucher, usage });
}

export async function reserveVoucher(input: {
  code: string;
  subtotal: number;
  customerId?: string | null;
  identityHash?: string | null;
  now?: Date;
}): Promise<VoucherReservationResult> {
  return withTransaction((tx) => reserveVoucherInTransaction(tx, input));
}

export async function reserveVoucherInTransaction(
  tx: DatabaseTransaction,
  input: {
    code: string;
    subtotal: number;
    customerId?: string | null;
    identityHash?: string | null;
    now?: Date;
  },
): Promise<VoucherReservationResult> {
  const normalized = normalizeVoucherCode(input.code);
  if (!normalized)
    return { ...invalidResult(input.subtotal, null, "NOT_FOUND"), reservation: null };

  const voucher = await lockVoucherByNormalizedCode(tx, normalized);
  if (!voucher)
    return { ...invalidResult(input.subtotal, null, "NOT_FOUND"), reservation: null };
  const usage = await getVoucherUsage(tx, {
    voucherId: voucher.id,
    customerId: input.customerId,
    identityHash: input.identityHash,
  });
  const validation = validateVoucherSnapshot({ ...input, voucher, usage });
  if (!validation.valid) return { ...validation, reservation: null };
  const reservation = await insertVoucherReservation(tx, {
    voucherId: voucher.id,
    customerId: input.customerId,
    identityHash: input.identityHash,
    discountAmount: validation.discountAmount,
  });
  return { ...validation, reservation };
}

export async function linkVoucherReservation(
  tx: DatabaseTransaction,
  reservationId: string,
  orderId: string,
) {
  return linkVoucherReservationToOrder(tx, reservationId, orderId);
}

async function transitionVoucherForOrder(
  tx: DatabaseTransaction,
  orderId: string,
  action: "REDEEM" | "RELEASE",
): Promise<VoucherTransitionResult | null> {
  const reservation = await lockVoucherRedemptionByOrderId(tx, orderId);
  if (!reservation) return null;
  const transition = resolveVoucherTransition(reservation.status, action);
  if (transition === "IDEMPOTENT")
    return { ok: true, reservation, errorCode: null };
  if (transition === "RESERVATION_RELEASED")
    return { ok: false, reservation, errorCode: "RESERVATION_RELEASED" };
  if (transition === "RESERVATION_REDEEMED")
    return { ok: false, reservation, errorCode: "RESERVATION_REDEEMED" };
  const changed = action === "REDEEM"
    ? await markVoucherRedemptionRedeemed(tx, reservation.id, orderId)
    : await markVoucherRedemptionReleased(tx, reservation.id);
  return changed
    ? { ok: true, reservation: changed, errorCode: null }
    : { ok: false, reservation, errorCode: action === "REDEEM" ? "ORDER_CONFLICT" : "RESERVATION_REDEEMED" };
}

export function redeemVoucherForOrderInTransaction(tx: DatabaseTransaction, orderId: string) {
  return transitionVoucherForOrder(tx, orderId, "REDEEM");
}

export function releaseVoucherForOrderInTransaction(tx: DatabaseTransaction, orderId: string) {
  return transitionVoucherForOrder(tx, orderId, "RELEASE");
}

const VOUCHER_PUBLIC_MESSAGES: Record<VoucherErrorCode, string> = {
  NOT_FOUND: "Mã giảm giá không hợp lệ.",
  DISABLED: "Mã giảm giá đã ngừng áp dụng.",
  NOT_STARTED: "Mã giảm giá chưa đến thời gian áp dụng.",
  EXPIRED: "Mã giảm giá đã hết hạn.",
  MIN_ORDER_NOT_MET: "Đơn hàng chưa đạt giá trị tối thiểu của mã giảm giá.",
  TOTAL_LIMIT_REACHED: "Mã giảm giá đã hết lượt sử dụng.",
  CUSTOMER_LIMIT_REACHED: "Bạn đã sử dụng hết lượt của mã giảm giá này.",
  CUSTOMER_IDENTITY_REQUIRED: "Không thể xác định lượt sử dụng mã giảm giá. Vui lòng tải lại trang.",
  INVALID_CONFIGURATION: "Mã giảm giá đang tạm thời không khả dụng.",
};

export function voucherPublicMessage(code: VoucherErrorCode) {
  return VOUCHER_PUBLIC_MESSAGES[code];
}

export class VoucherOrderError extends Error {
  constructor(public readonly voucherCode: VoucherErrorCode) {
    super(voucherPublicMessage(voucherCode));
    this.name = "VoucherOrderError";
  }
}

export async function redeemVoucherReservation(input: {
  reservationId: string;
  orderId: string;
}): Promise<VoucherTransitionResult> {
  try {
    return await withTransaction(async (tx) => {
      const reservation = await lockVoucherRedemption(tx, input.reservationId);
      if (!reservation)
        return { ok: false, reservation: null, errorCode: "RESERVATION_NOT_FOUND" };
      const transition = resolveVoucherTransition(reservation.status, "REDEEM");
      if (transition === "IDEMPOTENT") {
        if (reservation.order_id !== input.orderId)
          return { ok: false, reservation, errorCode: "ORDER_CONFLICT" };
        return { ok: true, reservation, errorCode: null };
      }
      if (transition === "RESERVATION_RELEASED")
        return { ok: false, reservation, errorCode: "RESERVATION_RELEASED" };
      if (reservation.order_id && reservation.order_id !== input.orderId)
        return { ok: false, reservation, errorCode: "ORDER_CONFLICT" };
      const redeemed = await markVoucherRedemptionRedeemed(
        tx,
        reservation.id,
        input.orderId,
      );
      return redeemed
        ? { ok: true, reservation: redeemed, errorCode: null }
        : { ok: false, reservation, errorCode: "ORDER_CONFLICT" };
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      return { ok: false, reservation: null, errorCode: "ORDER_CONFLICT" };
    throw error;
  }
}

export async function releaseVoucherReservation(
  reservationId: string,
): Promise<VoucherTransitionResult> {
  return withTransaction(async (tx) => {
    const reservation = await lockVoucherRedemption(tx, reservationId);
    if (!reservation)
      return { ok: false, reservation: null, errorCode: "RESERVATION_NOT_FOUND" };
    const transition = resolveVoucherTransition(reservation.status, "RELEASE");
    if (transition === "IDEMPOTENT")
      return { ok: true, reservation, errorCode: null };
    if (transition === "RESERVATION_REDEEMED")
      return { ok: false, reservation, errorCode: "RESERVATION_REDEEMED" };
    const released = await markVoucherRedemptionReleased(tx, reservation.id);
    return released
      ? { ok: true, reservation: released, errorCode: null }
      : { ok: false, reservation, errorCode: "RESERVATION_REDEEMED" };
  });
}
