import { readFileSync } from "node:fs";
import postgres from "postgres";

// node --env-file=.env.local scripts/setup-order-expiration-scheduler.mjs
// Apply 068 and deploy the application before enabling this scheduler.
const baseUrl = process.argv.find((arg) => arg.startsWith("--url="))?.slice(6)
  || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
if (!process.env.SUPABASE_OWNER_URL || (process.env.CRON_SECRET?.length ?? 0) < 32 || !baseUrl?.startsWith("https://")) {
  throw new Error("SUPABASE_OWNER_URL, CRON_SECRET and an HTTPS app URL are required");
}
const sql = postgres(process.env.SUPABASE_OWNER_URL, { max: 1, prepare: false, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    for (const [name, value] of [["accre_worker_base_url", baseUrl], ["accre_worker_cron_secret", process.env.CRON_SECRET]]) {
      const [existing] = await tx`select id from vault.secrets where name = ${name}`;
      if (existing) await tx`select vault.update_secret(${existing.id}::uuid, ${value}, ${name})`;
      else await tx`select vault.create_secret(${value}, ${name})`;
    }
    const migration = readFileSync(new URL("../supabase/migrations/069_order_expiration_scheduler.sql", import.meta.url), "utf8");
    await tx.unsafe(migration.replace(/^begin;\s*/, "").replace(/commit;\s*$/, ""));
  });
  console.log("Order expiration scheduler enabled: every 15 seconds when work is due.");
} catch (error) {
  // Database errors can contain bound values. Only expose the error code.
  console.error("Order expiration scheduler setup failed", { code: error?.code ?? "UNKNOWN" });
  process.exitCode = 1;
} finally {
  await sql.end();
}
