# Production Security Checklist V2

Do not enable `PROVIDER_FULFILLMENT_ENABLED=true` until every critical row is PASS.

| Control | Status | Evidence / required action |
| --- | --- | --- |
| Database private | FAIL | Apply migration `015_security_hardening_v2.sql`, then verify sensitive tables exist only in `private`. |
| Data API disabled | FAIL | Supabase Dashboard: Settings > API > disable Data API after migration and smoke test. Runtime code no longer uses it. |
| Admin MFA | FAIL | Run `npm run admin:create` with bootstrap env, enroll TOTP, remove bootstrap env, then test login and re-auth. |
| RLS and grants | FAIL | Verify `anon`/`authenticated` have no private schema usage and `app_runtime` is the only application role. |
| Webhook verify | PASS | Official `@payos/node` `webhooks.verify()` runs before payment processing; invalid signatures return 400. |
| Transaction / outbox | PASS | Verified payment event, paid order, order event, and pending job use one PostgreSQL transaction. |
| Duplicate protection | PASS | Unique payOS transaction/order indexes plus locked order and unique fulfillment idempotency key. |
| UNKNOWN reconciliation | FAIL | UNKNOWN is quarantined and cannot auto-retry; provider-specific query reconciliation is still required where supported. |
| Delivery encryption | FAIL | AES-256-GCM code and versioned columns are present. Migration intentionally stops if plaintext delivery rows still exist. Encrypt/migrate them first. |
| Secrets rotation | FAIL | Rotate every key that has been pasted/shared, update Vercel, redeploy, and revoke old values. |
| Backup + restore test | FAIL | Create an encrypted backup and perform a timed restore into an isolated project. Record RPO/RTO and row counts. |
| Alerting | FAIL | Alert on payment mismatch, webhook verification failures, UNKNOWN jobs, circuit open, low balance, and repeated admin auth failures. |
| Small-value payOS E2E | FAIL | Complete one real low-value payment and verify exactly one event, paid transition, job, provider call, and encrypted delivery. |

## Database rollout

1. Back up the database and test restore before schema movement.
2. Check for plaintext delivery data: `select count(*) from public.orders where delivery_data is not null;`.
3. If the count is non-zero, use a one-time application migration with `DELIVERY_ENCRYPTION_KEY_V1`; never export plaintext to logs or CI artifacts.
4. Apply migrations through `015_security_hardening_v2.sql` in a staging project first.
5. Set a strong password for `app_runtime`, enable LOGIN, and create the pooled `DATABASE_URL` for that role. Do not use `postgres`/owner in Vercel.
6. Run `npm run test`, `npm run security:scan`, and the DB integration checks against staging.
7. Disable Supabase Data API and verify product, checkout, admin, webhook, and cron routes.

## Secret rotation

Generate secrets locally with a cryptographic RNG. For the delivery key use 32 random bytes encoded as base64. Add the new key as a new version, deploy code that can decrypt old and new versions, re-encrypt rows in bounded batches, then remove the old key only after verification. Rotate payOS/provider keys in their control panels before deleting old Vercel values. Treat any value pasted into chat, tickets, logs, or source as compromised.

## Manual platform actions

- Supabase: backup/restore test, apply migration, configure `app_runtime`, revoke owner URL from Vercel, disable Data API, inspect grants and slow queries.
- Vercel: add server-only env values, protect production deployments, configure cron with `Authorization: Bearer ${CRON_SECRET}`, and keep `PROVIDER_FULFILLMENT_ENABLED=false` initially.
- payOS: rotate API/checksum keys, confirm the exact HTTPS webhook URL, and execute the low-value end-to-end test.
- Providers: rotate keys, confirm HTTPS purchase endpoints, idempotency/query capabilities, balance thresholds, and response contracts. Keep unverified providers disabled.

## Required environment

`DATABASE_URL`, `DATABASE_POOL_SIZE`, `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `DELIVERY_ENCRYPTION_KEY_V1`, `CRON_SECRET`, provider keys, and `PROVIDER_FULFILLMENT_ENABLED` are server-only. Only `NEXT_PUBLIC_APP_URL` is public. `ADMIN_ACTION_SECRET` is optional emergency server-to-server access and must never be read by browser code.
