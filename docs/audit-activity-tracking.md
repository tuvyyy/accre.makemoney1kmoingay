# Audit and activity tracking

## Data ownership

- `private.audit_logs` is the append-only business and security audit trail. It must not be pruned by activity retention jobs.
- `private.visitors` identifies a first-party browser profile with an opaque HttpOnly cookie.
- `private.visitor_sessions` represents a 30-minute inactivity session and stores only hashed IP/User-Agent plus parsed device labels.
- `private.activity_events` stores the allowlisted storefront funnel events.

The browser never sends a trusted visitor, session, customer, or order ID. Route handlers resolve those identities from server cookies, authenticated sessions, order access rules, and database records.

## Privacy rules

- Never store raw IP addresses or raw User-Agent strings.
- Never add passwords, credentials, session/access tokens, API keys, delivery data, banking secrets, or raw payment payloads to audit/activity metadata.
- Sanitize paths and referrers so query strings are not retained.
- Metadata is an allowlist at the public activity boundary and is redacted again by server writers.

## Retention recommendation

Keep the audit trail according to the shop's financial and incident-response policy. A reasonable future activity policy is 90-180 days for raw `activity_events` and expired visitor sessions, with longer-lived daily aggregates. No destructive cleanup or cron is enabled by this phase.

## Admin module

`/admin/activity` is protected by the existing admin layout and provides four URL-backed views: overview, audit trail, activity events, and visitor sessions. `/admin/activity/visitors/[id]` provides browser-visitor drill-down without claiming that the visitor represents one unique person.

`lib/tracking/admin-analytics.ts` performs date filtering, bot exclusion, aggregation, sorting, and 50-row pagination in PostgreSQL. The admin renderer sanitizes metadata again and never selects raw IP hashes; it only receives a boolean indicating whether a privacy-preserving network identity was recorded.

Apply migrations `028_audit_activity_tracking.sql` and `029_audit_activity_query_indexes.sql` in order before enabling the module in production. Until then, authentication and order creation use the legacy-compatible path and the admin module shows a migration-required message instead of querying missing tables.
