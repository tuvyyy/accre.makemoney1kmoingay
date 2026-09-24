import "server-only";
import { database, withTransaction } from "@/lib/database";
import { hashToken, randomToken } from "@/lib/security/crypto";
import { appLogger } from "@/lib/security/logger";

export const CUSTOMER_DEVICE_COOKIE = process.env.NODE_ENV === "production"
  ? "__Host-customer_device_token"
  : "customer_device_token";

export type CustomerDevice = {
  id: string;
  customer_id: string;
  device_name: string | null;
  user_agent: string | null;
  first_seen_at: string;
  last_seen_at: string;
  revoked_at: string | null;
  status: "ACTIVE" | "REVOKED";
};

export type DeviceVerificationResult =
  | { ok: true; deviceId: string; rawToken: string; isNew: boolean }
  | { ok: false; error: "DEVICE_LIMIT_REACHED" | "CUSTOMER_NOT_FOUND" | "CUSTOMER_INACTIVE"; message: string };

/**
 * Validates an existing device token or registers a new device slot for a customer.
 * Enforces strict maximum 2 ACTIVE devices per customer in a database transaction.
 */
export async function registerOrVerifyCustomerDevice(input: {
  customerId: string;
  rawToken?: string | null;
  userAgent?: string | null;
  deviceName?: string | null;
}): Promise<DeviceVerificationResult> {
  return withTransaction(async (tx) => {
    // 1. Check customer status
    const [customer] = await tx<{ id: string; status: string }[]>`
      select id, status from otp.customers where id = ${input.customerId} for update
    `;

    if (!customer) {
      return { ok: false, error: "CUSTOMER_NOT_FOUND", message: "Khách hàng không tồn tại" };
    }

    if (customer.status !== "ACTIVE") {
      return { ok: false, error: "CUSTOMER_INACTIVE", message: "Khách hàng đang bị khóa hoặc vô hiệu hóa" };
    }

    // 2. If browser provided a device token, check if it's already an active device
    if (input.rawToken && input.rawToken.trim()) {
      const hashed = hashToken(input.rawToken.trim());
      const [existingDevice] = await tx<CustomerDevice[]>`
        select id, customer_id, device_name, user_agent, first_seen_at::text, last_seen_at::text, revoked_at::text, status
        from otp.customer_devices
        where device_token_hash = ${hashed} and customer_id = ${input.customerId}
        limit 1
      `;

      if (existingDevice && existingDevice.status === "ACTIVE") {
        // Touch last_seen_at and return existing slot without consuming new slot
        await tx`
          update otp.customer_devices set
            last_seen_at = now(),
            user_agent = coalesce(${input.userAgent?.slice(0, 500) || null}, user_agent)
          where id = ${existingDevice.id}
        `;

        appLogger.deviceRegistration({
          customerId: input.customerId,
          result: "VERIFIED_EXISTING",
          deviceId: existingDevice.id,
        });

        return {
          ok: true,
          deviceId: existingDevice.id,
          rawToken: input.rawToken.trim(),
          isNew: false,
        };
      }
    }

    // 3. Count current active devices for this customer
    const [activeCountRow] = await tx<{ count: number }[]>`
      select count(*)::int as count
      from otp.customer_devices
      where customer_id = ${input.customerId} and status = 'ACTIVE'
    `;

    const activeCount = Number(activeCountRow?.count ?? 0);
    if (activeCount >= 2) {
      appLogger.deviceRegistration({
        customerId: input.customerId,
        result: "LIMIT_REACHED",
      });

      return {
        ok: false,
        error: "DEVICE_LIMIT_REACHED",
        message: "Bạn đã đăng ký tối đa 2 thiết bị. Vui lòng liên hệ Admin để thu hồi thiết bị cũ.",
      };
    }

    // 4. Enroll new device slot
    const newRawToken = randomToken(32);
    const tokenHash = hashToken(newRawToken);

    const [created] = await tx<{ id: string }[]>`
      insert into otp.customer_devices (
        customer_id, device_token_hash, device_name, user_agent, status
      ) values (
        ${input.customerId},
        ${tokenHash},
        ${input.deviceName?.slice(0, 100) || null},
        ${input.userAgent?.slice(0, 500) || null},
        'ACTIVE'
      )
      returning id
    `;

    appLogger.deviceRegistration({
      customerId: input.customerId,
      result: "ENROLLED",
      deviceId: created.id,
    });

    return {
      ok: true,
      deviceId: created.id,
      rawToken: newRawToken,
      isNew: true,
    };
  });
}

/**
 * Validates that a raw token belongs to an ACTIVE device of the given customer.
 */
export async function validateCustomerDeviceToken(
  customerId: string,
  rawToken?: string | null,
): Promise<{ valid: boolean; deviceId?: string }> {
  if (!rawToken || !rawToken.trim()) return { valid: false };

  const hashed = hashToken(rawToken.trim());
  const sql = database();
  const [row] = await sql<{ id: string }[]>`
    select id
    from otp.customer_devices
    where customer_id = ${customerId}
      and device_token_hash = ${hashed}
      and status = 'ACTIVE'
    limit 1
  `;

  if (!row) return { valid: false };

  // Touch last_seen_at asynchronously
  void sql`update otp.customer_devices set last_seen_at = now() where id = ${row.id}`.catch(() => undefined);

  return { valid: true, deviceId: row.id };
}

/**
 * Lists devices for a customer.
 */
export async function listCustomerDevices(customerId: string): Promise<CustomerDevice[]> {
  const sql = database();
  const rows = await sql<CustomerDevice[]>`
    select id, customer_id, device_name, user_agent, first_seen_at::text, last_seen_at::text, revoked_at::text, status
    from otp.customer_devices
    where customer_id = ${customerId}
    order by first_seen_at desc
  `;
  return rows;
}

/**
 * Revokes a device slot.
 */
export async function revokeCustomerDevice(deviceId: string, customerId?: string): Promise<boolean> {
  const sql = database();
  const result = await sql`
    update otp.customer_devices set
      status = 'REVOKED',
      revoked_at = now()
    where id = ${deviceId}
      and (${customerId ?? null}::uuid is null or customer_id = ${customerId ?? null})
      and status = 'ACTIVE'
    returning id
  `;
  return result.length > 0;
}
