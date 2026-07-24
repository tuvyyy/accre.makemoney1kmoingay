import "server-only";
import { database, withTransaction } from "@/lib/database";
import { hashPassword, validatePassword, verifyPassword } from "@/lib/security/password";
import { hasCustomerApprovalSchema } from "@/lib/auth/customer-approval-schema";

export type CustomerApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";

type CustomerAuthRow = {
  id: string;
  email: string;
  name: string | null;
  password_hash: string | null;
  is_active: boolean;
  approval_status: CustomerApprovalStatus;
};

export async function registerCustomer(input: { name: string; email: string; password: string }) {
  if (!validatePassword(input.password)) throw new Error("Password must be between 12 and 128 characters");
  const passwordHash = await hashPassword(input.password);
  let customer: CustomerAuthRow | undefined;
  if (await hasCustomerApprovalSchema()) {
    [customer] = await database()<CustomerAuthRow[]>`
      insert into private.customers (
        name, contact, email, password_hash, password_changed_at,
        is_active, approval_status
      ) values (
        ${input.name}, ${input.email}, ${input.email}, ${passwordHash}, now(),
        true, 'PENDING'
      )
      returning id, email, name, password_hash, is_active, approval_status
    `;
  } else {
    [customer] = await database()<CustomerAuthRow[]>`
      insert into private.customers (name, contact, email, password_hash, password_changed_at, is_active)
      values (${input.name}, ${input.email}, ${input.email}, ${passwordHash}, now(), false)
      returning id, email, name, password_hash, is_active, 'PENDING'::text as approval_status
    `;
  }
  return customer;
}

export async function authenticateCustomer(email: string, password: string) {
  let customer: CustomerAuthRow | undefined;
  if (await hasCustomerApprovalSchema()) {
    [customer] = await database()<CustomerAuthRow[]>`
      select id, email, name, password_hash, is_active, approval_status
      from private.customers where lower(email) = lower(${email}) limit 1
    `;
  } else {
    [customer] = await database()<CustomerAuthRow[]>`
      select id, email, name, password_hash, is_active,
        case when is_active then 'APPROVED' else 'PENDING' end::text as approval_status
      from private.customers where lower(email) = lower(${email}) limit 1
    `;
  }
  if (!customer?.password_hash || !(await verifyPassword(customer.password_hash, password))) return null;
  return customer;
}

export async function changeCustomerPassword(customerId: string, currentPassword: string, newPassword: string) {
  if (!validatePassword(newPassword)) throw new Error("Password must be between 12 and 128 characters");
  const [customer] = await database()<CustomerAuthRow[]>`
    select id, email, name, password_hash, is_active, approval_status
    from private.customers where id = ${customerId} for update
  `;
  if (!customer?.password_hash || !(await verifyPassword(customer.password_hash, currentPassword))) return false;
  const passwordHash = await hashPassword(newPassword);
  await withTransaction(async (tx) => {
    await tx`update private.customers set password_hash = ${passwordHash}, password_changed_at = now(), updated_at = now() where id = ${customerId}`;
    await tx`update private.customer_sessions set revoked_at = now() where customer_id = ${customerId} and revoked_at is null`;
  });
  return true;
}

export async function resetCustomerPassword(customerId: string, newPassword: string) {
  if (!validatePassword(newPassword)) throw new Error("Password must be between 12 and 128 characters");
  const passwordHash = await hashPassword(newPassword);
  await withTransaction(async (tx) => {
    await tx`update private.customers set password_hash = ${passwordHash}, password_changed_at = now(), updated_at = now() where id = ${customerId}`;
    await tx`update private.customer_sessions set revoked_at = now() where customer_id = ${customerId} and revoked_at is null`;
  });
}
