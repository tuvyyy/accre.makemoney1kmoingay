import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { normalizeAdminOrderListQuery } from "@/lib/admin-order-list";
import { getAdminOrdersPage, getOrderByCode } from "@/lib/db/orders";
import { getAdminSession } from "@/lib/auth/session";
import { withTransaction } from "@/lib/database";
import { parseMoneyInput } from "@/lib/money";
import { generateOrderCode } from "@/lib/order";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { isWarrantyPolicy } from "@/lib/warranty";
import { createOriginalFulfillmentRecord } from "@/lib/services/order-fulfillment-records";
import type { OrderStatus } from "@/types";

import { getAdminOrderSummary } from "@/lib/db/admin-summaries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authError = await requireAdminApi(request, { permission: "orders.read" });
  if (authError) return authError;

  const url = new URL(request.url);
  if (url.searchParams.get("summary_only") === "true") {
    return NextResponse.json(
      { ok: true, summary: await getAdminOrderSummary() },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  const query = normalizeAdminOrderListQuery(Object.fromEntries(url.searchParams.entries()));
  return NextResponse.json(
    { data: await getAdminOrdersPage(query), ok: true },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

const MANUAL_STATUSES = new Set<OrderStatus>(["CHO_XU_LY_THU_CONG", "DA_GIAO_HANG"]);

export async function POST(request: Request) {
  const authError = enforceRequestBodyLimit(request, 16 * 1024)
    ?? await requireAdminApi(request, { permission: "orders.write", mutation: true });
  if (authError) return authError;
  const session = await getAdminSession();
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, message: "Dữ liệu đơn hàng không hợp lệ" }, { status: 400 });

  const customerName = typeof body.customer_name === "string" ? body.customer_name.trim() : "";
  const customerContact = typeof body.customer_contact === "string" ? body.customer_contact.trim() : "";
  const productName = typeof body.product_name === "string" ? body.product_name.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  const providerId = typeof body.provider_id === "string" ? body.provider_id.trim() : "";
  const sellPrice = parseMoneyInput(body.sell_price as string | number | null | undefined);
  const requestedCost = parseMoneyInput(body.cost_price as string | number | null | undefined) ?? 0;
  const status = typeof body.status === "string" && MANUAL_STATUSES.has(body.status as OrderStatus)
    ? body.status as OrderStatus
    : "DA_GIAO_HANG";
  const warrantyPolicy = body.warranty_policy == null || body.warranty_policy === ""
    ? null
    : isWarrantyPolicy(body.warranty_policy) ? body.warranty_policy : undefined;
  const soldAt = typeof body.sold_at === "string" ? new Date(body.sold_at) : new Date();

  if (customerName.length < 2 || customerName.length > 100) {
    return NextResponse.json({ ok: false, message: "Tên khách hàng phải có từ 2 đến 100 ký tự" }, { status: 400 });
  }
  if (providerId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(providerId)) {
    return NextResponse.json({ ok: false, message: "Mã kho không hợp lệ" }, { status: 400 });
  }
  if (customerContact.length > 100 || productName.length < 2 || productName.length > 200) {
    return NextResponse.json({ ok: false, message: "Thông tin khách hàng hoặc sản phẩm không hợp lệ" }, { status: 400 });
  }
  if (sellPrice == null || sellPrice <= 0 || sellPrice > 1_000_000_000 || requestedCost < 0 || requestedCost > sellPrice) {
    return NextResponse.json({ ok: false, message: "Giá bán hoặc giá vốn không hợp lệ" }, { status: 400 });
  }
  if (warrantyPolicy === undefined || note.length > 500 || Number.isNaN(soldAt.getTime()) || soldAt.getTime() > Date.now() + 5 * 60_000) {
    return NextResponse.json({ ok: false, message: "Bảo hành, ghi chú hoặc ngày bán không hợp lệ" }, { status: 400 });
  }

  try {
    const orderCode = await withTransaction(async (tx) => {
      const [provider] = await tx<Array<{ code: string; id: string }>>`
        select id, code from private.providers
        where is_active = true and archived_at is null
          and ((${providerId || null}::uuid is null and code = 'OWN_STORE')
            or id = ${providerId || null}::uuid)
        order by (code = 'OWN_STORE') desc
        limit 1
      `;
      if (!provider) throw new Error("PROVIDER_NOT_FOUND");
      const costPrice = requestedCost;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const code = generateOrderCode();
        try {
          const [order] = await tx<Array<{ id: string }>>`
            insert into private.orders (
              order_code, customer_name, customer_contact, customer_note,
              provider_id, product_name, list_price_snapshot, discount_amount,
              sell_price, cost_price, warranty_policy_snapshot,
              payment_content, payment_provider, payment_status, paid_amount, paid_at,
              status, fulfillment_type, note, delivered_at, created_at, updated_at
            ) values (
              ${code}, ${customerName}, ${customerContact || "Không lưu"}, ${note || null},
              ${provider.id}, ${productName}, ${sellPrice}, 0,
              ${sellPrice}, ${costPrice}, ${warrantyPolicy},
              ${code}, 'ADMIN_MANUAL', 'PAID', ${sellPrice}, ${soldAt},
              ${status}, 'MANUAL', 'Đơn bán ngoài hệ thống được admin ghi nhận.',
              ${status === "DA_GIAO_HANG" ? soldAt : null}, ${soldAt}, ${soldAt}
            ) returning id
          `;
          await tx`
            insert into private.order_events (order_id, order_code, action, old_status, new_status, actor, metadata)
            values (${order.id}, ${code}, 'ADMIN_MANUAL_ORDER_CREATED', null, ${status}, 'ADMIN',
              ${tx.json({ adminId: session?.adminId ?? null, source: provider.code })})
          `;
          if (status === "DA_GIAO_HANG") {
            await createOriginalFulfillmentRecord(tx, {
              orderId: order.id,
              actorId: session?.adminId ?? null,
              actorType: "ADMIN",
              metadata: { deliveredByAdminId: session?.adminId ?? null, source: "ADMIN_MANUAL_ORDER" },
            });
          }
          await tx`
            insert into private.audit_logs (event_type, actor_type, actor_id, order_id, outcome, metadata)
            values ('ADMIN_MANUAL_ORDER_CREATED', 'ADMIN', ${session?.adminId ?? null}, ${order.id}, 'SUCCESS',
              ${tx.json({ providerCode: provider.code, sellPrice, costPrice, status })})
          `;
          return code;
        } catch (error) {
          if ((error as { code?: string }).code !== "23505" || attempt === 2) throw error;
        }
      }
      throw new Error("ORDER_CODE_FAILED");
    });
    const order = await getOrderByCode(orderCode);
    return NextResponse.json({ data: order, ok: true }, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "CREATE_FAILED";
    const message = code === "PROVIDER_NOT_FOUND" ? "Không tìm thấy kho đã chọn" : "Không thể thêm đơn thủ công";
    return NextResponse.json({ ok: false, message }, { status: code === "PROVIDER_NOT_FOUND" ? 404 : 500 });
  }
}
