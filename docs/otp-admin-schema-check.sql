-- Read-only: lists missing columns used by the customer OTP/history endpoint.
-- No passwords, OTP secrets, customer records, or database settings are returned.
with expected(schema_name, table_name, columns_csv) as (values
  ('private', 'customers', 'id,name,email,phone,approval_status,is_active,password_hash,created_at'),
  ('private', 'otp_access_grants', 'id,customer_id,account_id,status,assigned_at,expires_at'),
  ('otp', 'accounts', 'id,email,label,status,normalized_email'),
  ('private', 'otp_access_events', 'id,customer_id,account_id,session_id,event_type,outcome,reason,occurred_at'),
  ('private', 'otp_session_details', 'session_id,device_id,browser,os,device_type'),
  ('private', 'otp_browser_devices', 'id,label'),
  ('private', 'customer_sessions', 'id,created_at,last_seen_at,revoked_at')
), required as (
  select schema_name, table_name, unnest(string_to_array(columns_csv, ',')) as column_name
  from expected
)
select r.schema_name || '.' || r.table_name || '.' || r.column_name as missing_column
from required r
left join information_schema.columns c
  on c.table_schema = r.schema_name and c.table_name = r.table_name and c.column_name = r.column_name
where c.column_name is null
order by 1;
