import "server-only";
import { withDatabaseReadRetry } from "@/lib/database";
import { hashToken } from "@/lib/security/crypto";

// Written by the owner in SQL, never by registration or public settings APIs.
// Bind preview access to immutable customer IDs, not names or browser flags.
export const STOREFRONT_PREVIEW_SETTING = "storefront_preview_customer_ids";

export async function isStorefrontPreviewCustomer(customerId: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(customerId)) return false;
  try {
    const [row] = await withDatabaseReadRetry(sql => sql<{ allowed: boolean }[]>`
      select exists (
        select 1 from private.customers c join private.settings p
          on p.key=${STOREFRONT_PREVIEW_SETTING}
        where c.id=${customerId}::uuid and c.is_active=true and c.approval_status='APPROVED'
          and jsonb_typeof(p.value)='array' and p.value ? c.id::text
      ) as allowed`);
    return row?.allowed === true;
  } catch {
    return false;
  }
}

export async function hasStorefrontPreviewSession(rawToken: string | undefined) {
  if (!rawToken || rawToken.length > 256) return false;
  try {
    const [row] = await withDatabaseReadRetry(sql => sql<{ allowed: boolean }[]>`
      select exists (
        select 1 from private.customer_sessions s
        join private.customers c on c.id=s.customer_id
        join private.settings p on p.key=${STOREFRONT_PREVIEW_SETTING}
        where s.token_hash=${hashToken(rawToken)} and s.revoked_at is null
          and s.expires_at>now() and s.absolute_expires_at>now()
          and c.is_active=true and c.approval_status='APPROVED'
          and jsonb_typeof(p.value)='array' and p.value ? c.id::text
      ) as allowed`);
    return row?.allowed === true;
  } catch {
    // Missing configuration, revoked sessions or DB failures keep maintenance closed.
    return false;
  }
}
