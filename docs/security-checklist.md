# Security Checklist

The authoritative go-live checklist is [production-security-checklist.md](./production-security-checklist.md).

Local required gates:

- `npm run typecheck`
- `npm run lint`
- `npm run test:security`
- `npm run security:scan`
- `npm run build`

Production remains blocked while any critical row in the go-live checklist is FAIL. In particular, keep `PROVIDER_FULFILLMENT_ENABLED=false` until migration, admin MFA enrollment, Data API shutdown, backup/restore, alerting, and the low-value payOS test are complete.
