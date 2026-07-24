import "server-only";
import { database } from "@/lib/database";

declare global {
  var __customerApprovalSchemaAvailable: boolean | undefined;
}

export async function hasCustomerApprovalSchema() {
  if (globalThis.__customerApprovalSchemaAvailable !== undefined) {
    return globalThis.__customerApprovalSchemaAvailable;
  }
  const [row] = await database()<{ available: boolean }[]>`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'private' and table_name = 'customers'
        and column_name = 'approval_status'
    ) as available
  `;
  globalThis.__customerApprovalSchemaAvailable = Boolean(row?.available);
  return globalThis.__customerApprovalSchemaAvailable;
}
