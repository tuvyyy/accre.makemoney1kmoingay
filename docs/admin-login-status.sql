-- Read-only diagnosis for the production admin account.
-- Returns status flags only; never returns a password hash or MFA secret.
select
  email,
  is_active,
  password_hash is not null and length(password_hash) > 0 as password_configured,
  mfa_enabled,
  (
    totp_secret_ciphertext is not null
    and totp_secret_iv is not null
    and totp_secret_auth_tag is not null
    and totp_key_version is not null
  ) as mfa_configured
from private.admin_users
where lower(email) = 'admin@accrehen.local';

-- Run this second SELECT separately to inspect the latest login attempts.
-- Failures are logged anonymously, so these are project-wide admin events.
-- Compare the timestamps with your own attempt; no credentials are returned.
select
  created_at at time zone 'Asia/Ho_Chi_Minh' as time_vietnam,
  event_type,
  outcome,
  metadata ->> 'reason' as reason
from private.audit_logs
where event_type in ('ADMIN_LOGIN_FAILURE', 'ADMIN_LOGIN_SUCCESS', 'ADMIN_MFA_FAILURE')
order by created_at desc
limit 8;
