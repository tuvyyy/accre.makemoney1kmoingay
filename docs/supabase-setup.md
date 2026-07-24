# Supabase PostgreSQL Runtime Setup

The application uses Supabase only as managed PostgreSQL. It does not use the Supabase browser client, service-role key, or Data API.

1. Back up and restore-test the project.
2. Apply all migrations through `supabase/migrations/015_security_hardening_v2.sql` in staging.
3. Run `npm run setup:secure-runtime` and choose the SQL Editor option. Paste the generated `supabase/runtime-login-bootstrap.sql` into the SQL Editor for the same project and run it. This avoids requiring the project database password.
4. The setup script creates a restricted project-specific `botacc_runtime_login`, stores its pooled connection string as server-only `DATABASE_URL`, and verifies the role before continuing. The generated bootstrap file is gitignored and contains only a one-way SCRAM verifier.
5. Run the security and application smoke tests.
6. Disable Data API in Supabase Dashboard. If the dashboard supports exposed-schema selection instead, expose no application schema.
7. Verify `anon` and `authenticated` cannot use the `private` schema or access `public.shop_products`.

Never use the database owner connection in application runtime. Keep a separate owner URL only in a protected migration environment.
