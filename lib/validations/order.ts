export type CreateOrderInput = {
  product_slug: string;
  customer_name: string;
  customer_contact: string;
  customer_note?: string | null;
  voucher_code?: string | null;
  quantity?: number;
};

export type OrderValidationResult =
  | { ok: true; data: CreateOrderInput }
  | { ok: false; message: string };

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateCreateOrderInput(input: unknown): OrderValidationResult {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Dữ liệu tạo đơn không hợp lệ" };
  }

  const record = input as Record<string, unknown>;
  if (record.quantity !== undefined && (typeof record.quantity !== "number"
    || !Number.isInteger(record.quantity) || record.quantity < 1 || record.quantity > 10)) {
    return { ok: false, message: "Số lượng phải là số nguyên từ 1 đến 10" };
  }
  const product_slug = asString(record.product_slug);
  const customer_name = asString(record.customer_name);
  const customer_contact = asString(record.customer_contact);
  const customer_note = asString(record.customer_note);
  const voucher_code = asString(record.voucher_code);

  if (!product_slug) {
    return { ok: false, message: "Thiếu sản phẩm cần mua" };
  }

  // Required customer fields depend on the resolved product and are enforced
  // server-side in createOrder. This layer still bounds untrusted input.
  if (customer_name.length > 100) {
    return { ok: false, message: "Tên khách không được quá 100 ký tự" };
  }

  if (customer_contact.length > 100) {
    return {
      ok: false,
      message: "Thông tin liên hệ không được quá 100 ký tự",
    };
  }

  if (customer_note.length > 500) {
    return { ok: false, message: "Ghi chú không được quá 500 ký tự" };
  }

  if (voucher_code.length > 64) {
    return { ok: false, message: "Mã giảm giá không hợp lệ" };
  }

  return {
    ok: true,
    data: {
      product_slug,
      customer_name,
      customer_contact,
      customer_note: customer_note || null,
      voucher_code: voucher_code || null,
      ...(record.quantity !== undefined ? { quantity: record.quantity as number } : {}),
    },
  };
}
