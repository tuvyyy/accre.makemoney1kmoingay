import postgres from "postgres";
import { pathToFileURL } from "node:url";
import { loadLocalEnv, maskedDatabaseSummary, validateRuntimeDatabaseUrl } from "./runtime-env.mjs";

const PRIVATE_TABLES = [
  "orders", "customers", "customer_sessions", "admin_users", "admin_sessions",
  "order_access_tokens", "payment_events", "order_events", "api_logs", "audit_logs",
  "rate_limits", "fulfillment_jobs", "providers", "provider_products", "settings",
  "visitors", "visitor_sessions", "activity_events",
];
const MOJIBAKE_PATTERN = [
  "\u00c2[\u0080-\u00bf]", "\u00c3[\u0080-\u00bf]",
  "\u00c4[\u0080-\u00bf\u2018\u2019\u201a\u201e]", "\u00c5[\u0080-\u00bf]",
  "\u00c6[\u0080-\u00bf]", "\u00e1[\u00ba\u00bb]",
  "\u00e2[\u20ac\u2020\u2022\u2122\u0153\u017e\u2013\u2014\u2018\u2019\u201c\u201d]",
  "\u0102[\u00a0\u00a1\u00aa\u00ac\u00b2\u00b3\u00b4\u00ba\u00bd]",
].join("|");

function safeErrorCode(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "CONNECTION_ERROR";
}

export async function checkRuntimeDatabase(databaseUrl = process.env.DATABASE_URL, { print = true } = {}) {
  const validation = validateRuntimeDatabaseUrl(databaseUrl);
  if (!validation.ok) return { ok: false, checks: { databaseUrl: false }, message: validation.reason };
  const runtimeRole = decodeURIComponent(validation.url.username).split(".")[0];
  if (print) console.log(`Runtime database: ${maskedDatabaseSummary(databaseUrl)}`);
  const sql = postgres(databaseUrl, { max: 1, connect_timeout: 10, idle_timeout: 2, prepare: false, ssl: "require" });
  const checks = {};
  let stage = "connect";
  try {
    stage = "identity";
    const [identity] = await sql`select current_user, session_user, current_setting('server_encoding') as encoding`;
    checks.runtimeIdentity = identity.current_user === runtimeRole && identity.session_user === runtimeRole;
    stage = "role restrictions";
    const [roles] = await sql`
      select
        pg_has_role(current_user, 'app_runtime', 'member') as is_runtime_member,
        (select not rolcanlogin from pg_roles where rolname = 'app_runtime') as runtime_no_login,
        (select rolcanlogin and not rolsuper and not rolcreatedb and not rolcreaterole and not rolreplication and not rolbypassrls from pg_roles where rolname = ${runtimeRole}) as login_restricted,
        not has_database_privilege(current_user, current_database(), 'CREATE') as no_database_create,
        (select pg_get_userbyid(nspowner) <> current_user from pg_namespace where nspname = 'private') as not_private_owner
    `;
    checks.runtimeMembership = roles.is_runtime_member === true;
    checks.runtimeNoLogin = roles.runtime_no_login === true;
    checks.loginRestricted = roles.login_restricted === true;
    checks.noDangerousOwnership = roles.no_database_create === true && roles.not_private_owner === true;
    checks.databaseUtf8 = identity.encoding === "UTF8";

    stage = "required table privileges";
    const required = PRIVATE_TABLES.map((table) => `private.${table}`).concat("public.shop_products");
    const privileges = await sql`
      select name,
        to_regclass(name) is not null as table_exists,
        coalesce(has_table_privilege(current_user, to_regclass(name), 'SELECT'), false) as can_select,
        coalesce(has_table_privilege(current_user, to_regclass(name), 'INSERT'), false) as can_insert,
        coalesce(has_table_privilege(current_user, to_regclass(name), 'UPDATE'), false) as can_update,
        coalesce(has_table_privilege(current_user, to_regclass(name), 'DELETE'), false) as can_delete
      from unnest(${required}::text[]) as required(name)
    `;
    checks.requiredTableAccess = privileges.length === required.length
      && privileges.every((row) => row.table_exists && row.can_select && row.can_insert && row.can_update && row.can_delete);

    stage = "schema isolation";
    const [isolation] = await sql`
      select
        to_regclass('private.orders') is not null
          and to_regclass('private.admin_sessions') is not null
          and to_regclass('private.fulfillment_jobs') is not null as migration_tables,
        to_regclass('private.visitors') is not null
          and to_regclass('private.visitor_sessions') is not null
          and to_regclass('private.activity_events') is not null as tracking_tables,
        exists (select 1 from information_schema.columns where table_schema='private' and table_name='orders' and column_name='delivery_ciphertext') as encrypted_delivery,
        not exists (select 1 from information_schema.columns where table_schema='private' and table_name='orders' and column_name='delivery_data') as no_plain_delivery,
        not coalesce((
          select has_table_privilege(current_user, relation.oid, 'SELECT')
          from pg_class relation
          join pg_namespace namespace on namespace.oid = relation.relnamespace
          where namespace.nspname = 'auth' and relation.relname = 'users'
        ), false) as no_auth_users,
        not coalesce((
          select has_table_privilege(current_user, relation.oid, 'SELECT')
          from pg_class relation
          join pg_namespace namespace on namespace.oid = relation.relnamespace
          where namespace.nspname = 'vault' and relation.relname = 'secrets'
        ), false) as no_vault_secrets
    `;
    checks.migration015 = isolation.migration_tables && isolation.encrypted_delivery && isolation.no_plain_delivery;
    checks.migration028 = isolation.tracking_tables === true;
    checks.noUnrelatedSecrets = isolation.no_auth_users && isolation.no_vault_secrets;

    stage = "UTF-8 data scan";
    const [encoding] = await sql`
      select
        (select count(*) from public.shop_products where coalesce(name,'') ~ ${MOJIBAKE_PATTERN} or coalesce(description,'') ~ ${MOJIBAKE_PATTERN}) as shop_product_rows,
        (select count(*) from private.providers where coalesce(name,'') ~ ${MOJIBAKE_PATTERN} or coalesce(description,'') ~ ${MOJIBAKE_PATTERN}) as provider_rows,
        (select count(*) from private.settings where value::text ~ ${MOJIBAKE_PATTERN}) as setting_rows
    `;
    const mojibakeCounts = {
      shopProducts: Number(encoding.shop_product_rows),
      providers: Number(encoding.provider_rows),
      settings: Number(encoding.setting_rows),
    };
    checks.databaseTextUtf8 = Object.values(mojibakeCounts).every((count) => count === 0);
    if (print && !checks.databaseTextUtf8) console.log(`Mojibake rows: ${JSON.stringify(mojibakeCounts)}`);
    checks.databaseReachable = true;
  } catch (error) {
    const code = safeErrorCode(error);
    return { ok: false, code, stage, checks: { ...checks, databaseReachable: false }, message: `Database check failed during ${stage} (${code})` };
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
  }
  const ok = Object.values(checks).every(Boolean);
  if (print) for (const [name, passed] of Object.entries(checks)) console.log(`${passed ? "PASS" : "FAIL"}: ${name}`);
  return { ok, checks, message: ok ? "Runtime database checks passed" : "One or more runtime database checks failed" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadLocalEnv();
  const result = await checkRuntimeDatabase();
  if (!result.ok) { console.error(result.message); process.exitCode = 1; }
}
