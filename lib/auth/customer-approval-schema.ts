import "server-only";
import { database } from "@/lib/database";

declare global {
  var __customerApprovalSchemaAvailable: boolean | undefined;
}

export async function hasCustomerApprovalSchema() {
  // A missing migration can be applied while a serverless instance stays warm.
  // Cache success only, so that instance can discover the repaired schema.
  if (globalThis.__customerApprovalSchemaAvailable === true) return true;
  const [row] = await database()<{ available: boolean }[]>`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'private' and table_name = 'customers'
        and column_name = 'approval_status'
    ) as available
  `;
  const available = Boolean(row?.available);
  if (available) globalThis.__customerApprovalSchemaAvailable = true;
  return available;
}
