import { input, password as passwordPrompt, select } from "@inquirer/prompts";
import { spawnSync } from "node:child_process";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { bootstrapAdmin } from "./create-admin.mjs";
import { checkRuntimeDatabase } from "./check-runtime-database.mjs";
import { ensureLocalSecrets } from "./ensure-local-secrets.mjs";
import { backupLocalEnv, isValidLocalSecret, loadLocalEnv, parseEnvFile, updateEnvFile, validateRuntimeDatabaseUrl } from "./runtime-env.mjs";

const status = {
  appRuntimeRole: false, appRuntimeLogin: false, roleMembership: false,
  databaseUrlRuntimeUser: false, migration015: false, environmentSecrets: false,
  adminBootstrap: false, totpEnrollment: false, adminLoginMfa: false,
  serviceRoleRemoved: false, securityTests: false, secretScan: false,
  encodingUtf8: false, fulfillmentDisabled: false,
};

function runNpm(script, extraEnv = {}) {
  const npmCli = process.env.npm_execpath;
  const command = npmCli ? process.execPath : "npm";
  const args = npmCli ? [npmCli, "run", script] : ["run", script];
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: !npmCli && process.platform === "win32",
  });
  if (result.error) console.error(`Could not run npm script ${script}: ${result.error.message}`);
  return result.status === 0;
}

function ownerSetupFailure(error) {
  const code = typeof error?.code === "string" ? error.code : "";
  if (code === "28P01") return "Supabase rejected the postgres password. Copy the pooler URL again and enter the project database password when prompted.";
  if (code === "42501") return "The supplied database user cannot change botacc_runtime_login. Use the postgres pooler URL, not an application role URL.";
  if (code === "42704") return "The app_runtime role does not exist. Apply migration 015 in the same Supabase project.";
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return "The pooler hostname could not be resolved. Copy the URL directly from Supabase Connect.";
  if (["ETIMEDOUT", "ECONNREFUSED"].includes(code)) return "The Supabase pooler could not be reached from this machine.";
  if (error instanceof Error && error.message.startsWith("The temporary")) return error.message;
  return `Could not configure botacc_runtime_login with the supplied Supabase URL${code ? ` (${code})` : ""}`;
}

function parseSupabaseOwnerUrl(value) {
  let parsed;
  try { parsed = new URL(value.trim()); } catch { throw new Error("The Supabase postgres connection URL is not valid"); }
  const username = decodeURIComponent(parsed.username);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !username.startsWith("postgres")) {
    throw new Error("Copy a postgres connection URL from Supabase Connect (its username must start with postgres)");
  }
  if (!parsed.hostname.endsWith("supabase.com") && !parsed.hostname.endsWith("supabase.co")) {
    throw new Error("The connection URL does not use a Supabase database host");
  }
  return parsed;
}

function createRuntimeCredentials(ownerUrl) {
  const parsed = new URL(ownerUrl.toString());
  const runtimePassword = randomBytes(32).toString("base64url");
  const salt = randomBytes(16);
  const iterations = 4096;
  const salted = pbkdf2Sync(runtimePassword, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  const verifier = `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
  const ownerUsername = decodeURIComponent(parsed.username);
  parsed.username = ownerUsername.includes(".")
    ? `botacc_runtime_login.${ownerUsername.split(".").slice(1).join(".")}`
    : "botacc_runtime_login";
  parsed.password = runtimePassword;
  parsed.searchParams.set("sslmode", "require");
  return { runtimeUrl: parsed.toString(), verifier };
}

function runtimeBootstrapSql(verifier) {
  return `-- Generated locally. The plaintext runtime password is not included here.
begin;

do $runtime_login$
begin
  if not exists (select 1 from pg_roles where rolname = 'botacc_runtime_login') then
    create role botacc_runtime_login
      login inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls
      connection limit 20 password '${verifier}';
  else
    if exists (
      select 1 from pg_roles
      where rolname = 'botacc_runtime_login'
        and (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls)
    ) then
      raise exception 'Refusing to modify a privileged role named botacc_runtime_login';
    end if;
    alter role botacc_runtime_login
      with login inherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls
      connection limit 20 password '${verifier}';
  end if;
end
$runtime_login$;

grant app_runtime to botacc_runtime_login;
alter role botacc_runtime_login set statement_timeout = '30s';
alter role botacc_runtime_login set lock_timeout = '10s';
alter role botacc_runtime_login set idle_in_transaction_session_timeout = '30s';

commit;
`;
}

function runtimeSourceHasNoServiceRole() {
  const files = ["app", "components", "lib"].flatMap((root) => {
    const result = spawnSync(process.execPath, ["-e", `const fs=require('fs'),p=require('path');function w(d){return fs.readdirSync(d).flatMap(n=>{const x=p.join(d,n),s=fs.statSync(x);return s.isDirectory()?w(x):[x]})}process.stdout.write(w('${root}').filter(x=>/\\.(ts|tsx|js|mjs)$/.test(x)).join('\\n'))`], { encoding: "utf8" });
    return result.stdout.trim().split(/\r?\n/).filter(Boolean);
  });
  return files.every((file) => !/SUPABASE_SERVICE_ROLE_KEY|supabaseAdminClient|@supabase\/supabase-js/.test(readFileSync(file, "utf8")));
}

function writeReport() {
  const labels = {
    appRuntimeRole: "app_runtime role", appRuntimeLogin: "botacc_runtime_login login",
    roleMembership: "role membership", databaseUrlRuntimeUser: "DATABASE_URL runtime user",
    migration015: "migration 015", environmentSecrets: "environment secrets",
    adminBootstrap: "admin bootstrap", totpEnrollment: "TOTP enrollment",
    adminLoginMfa: "admin login MFA", serviceRoleRemoved: "service role removed from runtime",
    securityTests: "security tests", secretScan: "secret scan",
    encodingUtf8: "encoding UTF-8", fulfillmentDisabled: "fulfillment disabled",
  };
  const rows = Object.entries(status).map(([name, passed]) => `| ${labels[name]} | ${passed ? "PASS" : "FAIL"} |`).join("\n");
  writeFileSync("docs/secure-runtime-setup-result.md", `# Secure Runtime Setup Result\n\nGenerated by \`npm run setup:secure-runtime\`. No secret values are recorded.\n\n| Check | Status |\n| --- | --- |\n${rows}\n`, "utf8");
}

async function configureDatabaseUrl() {
  let candidate = process.env.DATABASE_URL;
  const currentValidation = validateRuntimeDatabaseUrl(candidate);
  if (currentValidation.ok) {
    const currentCheck = await checkRuntimeDatabase(candidate, { print: true });
    if (currentCheck.ok) return { url: candidate, check: currentCheck };
    console.log(currentCheck.message);
  } else console.log(currentValidation.reason);

  const mode = await select({
    message: "How should the runtime database login be configured?",
    choices: [
      { name: "Use Supabase SQL Editor (no database password required)", value: "sql-editor" },
      { name: "Use the Supabase postgres pooler URL and configure botacc_runtime_login automatically", value: "owner" },
      { name: "I already have a botacc_runtime_login pooler URL", value: "runtime" },
    ],
  });

  if (mode === "sql-editor") {
    const suppliedUrl = await passwordPrompt({ message: "Paste the postgres Session/Transaction/Direct URL from Supabase Connect:", mask: "*" });
    const parsed = parseSupabaseOwnerUrl(suppliedUrl);
    const credentials = createRuntimeCredentials(parsed);
    const bootstrapPath = "supabase/runtime-login-bootstrap.sql";
    writeFileSync(bootstrapPath, runtimeBootstrapSql(credentials.verifier), { encoding: "utf8", mode: 0o600 });
    updateEnvFile({ DATABASE_URL: credentials.runtimeUrl });
    console.log(`\nCreated ${bootstrapPath}`);
    console.log("Open that file, copy all SQL into the Supabase SQL Editor for this same project, and click Run.");
    console.log("The SQL contains only a one-way SCRAM verifier, not the runtime password.");
    await input({ message: "After Supabase reports Success, press Enter to verify the runtime login:" });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const check = await checkRuntimeDatabase(credentials.runtimeUrl, { print: true });
    if (!check.ok) {
      if (check.code === "28P01") throw new Error("Runtime login was rejected. Run supabase/runtime-login-bootstrap.sql in the same project that supplied the connection URL, then retry.");
      if (check.code === "42704") throw new Error("app_runtime is missing. Apply migration 015 before running the runtime login bootstrap SQL.");
      throw new Error(check.message);
    }
    return { url: credentials.runtimeUrl, check };
  }

  if (mode === "owner") {
    const ownerUrl = await passwordPrompt({ message: "Paste the postgres Session/Transaction pooler URL from Supabase Connect:", mask: "*" });
    const parsed = parseSupabaseOwnerUrl(ownerUrl);
    const decodedPassword = decodeURIComponent(parsed.password || "");
    if (!decodedPassword || /^\[?YOUR-PASSWORD\]?$/i.test(decodedPassword)) {
      parsed.password = await passwordPrompt({ message: "Supabase project database password:", mask: "*" });
    }
    parsed.searchParams.set("sslmode", "require");
    const ownerSql = postgres(parsed.toString(), { max: 1, connect_timeout: 10, prepare: false, ssl: "require" });
    const credentials = createRuntimeCredentials(parsed);
    try {
      const [identity] = await ownerSql`select current_user, session_user`;
      if (identity.current_user !== "postgres" || identity.session_user !== "postgres") throw new Error("The temporary setup URL did not authenticate as postgres");
      await ownerSql.unsafe(runtimeBootstrapSql(credentials.verifier));
    } catch (error) {
      throw new Error(ownerSetupFailure(error));
    } finally {
      await ownerSql.end({ timeout: 1 }).catch(() => undefined);
    }
    candidate = credentials.runtimeUrl;
    const check = await checkRuntimeDatabase(candidate, { print: true });
    if (!check.ok) throw new Error(check.message);
    updateEnvFile({ DATABASE_URL: candidate });
    return { url: candidate, check };
  }

  while (true) {
    candidate = await passwordPrompt({ message: "Paste the botacc_runtime_login Supabase pooler DATABASE_URL:", mask: "*" });
    const validation = validateRuntimeDatabaseUrl(candidate);
    if (!validation.ok) { console.log(validation.reason); continue; }
    const check = await checkRuntimeDatabase(candidate, { print: true });
    if (!check.ok) { console.log(check.message); continue; }
    updateEnvFile({ DATABASE_URL: candidate });
    return { url: candidate, check };
  }
}

async function main() {
  backupLocalEnv();
  loadLocalEnv();
  ensureLocalSecrets({ print: true });
  updateEnvFile({ DATABASE_POOL_SIZE: "5", PROVIDER_FULFILLMENT_ENABLED: "false" });
  const env = parseEnvFile();
  const secretNames = ["DELIVERY_ENCRYPTION_KEY_V1", "ADMIN_ACTION_SECRET", "CRON_SECRET", "JWT_SECRET"];
  status.environmentSecrets = secretNames.every((name) => isValidLocalSecret(name, env[name]))
    && new Set(secretNames.map((name) => env[name])).size === secretNames.length;
  status.fulfillmentDisabled = env.PROVIDER_FULFILLMENT_ENABLED === "false";

  const runtime = await configureDatabaseUrl();
  process.env.DATABASE_URL = runtime.url;
  status.appRuntimeRole = runtime.check.checks.runtimeNoLogin === true;
  status.appRuntimeLogin = runtime.check.checks.runtimeIdentity === true && runtime.check.checks.loginRestricted === true;
  status.roleMembership = runtime.check.checks.runtimeMembership === true;
  status.databaseUrlRuntimeUser = runtime.check.checks.runtimeIdentity === true;
  status.migration015 = runtime.check.checks.migration015 === true;
  status.encodingUtf8 = runtime.check.checks.databaseUtf8 === true && runtime.check.checks.databaseTextUtf8 === true;

  const admin = await bootstrapAdmin({ print: true });
  status.adminBootstrap = admin.ok === true;
  status.totpEnrollment = admin.mfaEnrolled === true;
  status.adminLoginMfa = admin.authFlowVerified === true;
  status.serviceRoleRemoved = runtimeSourceHasNoServiceRole();

  const utf8Source = spawnSync(process.execPath, ["scripts/repair-utf8.mjs"], { stdio: "inherit" }).status === 0;
  status.encodingUtf8 = status.encodingUtf8 && utf8Source;
  const typecheck = runNpm("typecheck");
  const lint = runNpm("lint");
  const build = runNpm("build");
  status.securityTests = runNpm("test:security", { SECURITY_TEST_DATABASE_URL: runtime.url }) && typecheck && lint && build;
  status.secretScan = runNpm("scan:secrets");
  writeReport();
  const passed = Object.values(status).every(Boolean);
  for (const [name, value] of Object.entries(status)) console.log(`${value ? "PASS" : "FAIL"}: ${name}`);
  if (!passed) process.exitCode = 1;
}

try { await main(); }
catch (error) {
  writeReport();
  console.error(error instanceof Error ? error.message : "Secure runtime setup failed");
  process.exitCode = 1;
}
