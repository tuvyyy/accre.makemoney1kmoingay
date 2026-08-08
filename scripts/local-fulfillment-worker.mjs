import postgres from "postgres";

const enabled = process.env.PROVIDER_FULFILLMENT_ENABLED === "true";
const secret = process.env.CRON_SECRET ?? "";
const databaseUrl = process.env.DATABASE_URL ?? "";
const allowedProviders = (process.env.PROVIDER_FULFILLMENT_ALLOWED_CODES ?? "")
  .split(",")
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean);
const portIndex = process.argv.findIndex((value) => value === "--port");
const port = portIndex >= 0 ? Number(process.argv[portIndex + 1]) : 3000;

if (!enabled) process.exit(0);
if (!secret) {
  console.error("Local fulfillment worker requires CRON_SECRET.");
  process.exit(1);
}
if (!databaseUrl) {
  console.error("Local fulfillment worker requires DATABASE_URL.");
  process.exit(1);
}

const endpoint = `http://127.0.0.1:${port}/api/cron/process-fulfillment-jobs`;
const database = postgres(databaseUrl, {
  connect_timeout: 10,
  idle_timeout: 20,
  max: 1,
  prepare: false,
});
let running = false;
let stopped = false;

async function hasPendingJob() {
  const providerFilter = allowedProviders.length > 0
    ? database`and provider_code in ${database(allowedProviders)}`
    : database``;
  const [row] = await database`
    select exists (
      select 1 from private.fulfillment_jobs
      where (
        (status = 'PENDING' and (next_attempt_at is null or next_attempt_at <= now()))
        or (status = 'FAILED_SAFE' and next_attempt_at <= now())
      )
        and attempts < max_attempts
        ${providerFilter}
    ) as pending
  `;
  return row?.pending === true;
}

async function tick() {
  if (running || stopped) return;
  running = true;
  try {
    if (!await hasPendingJob()) return;
    const response = await fetch(endpoint, {
      headers: { authorization: `Bearer ${secret}` },
      method: "POST",
      signal: AbortSignal.timeout(30_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error(`Local fulfillment worker HTTP ${response.status}.`);
    } else if (Number(payload.processed) > 0) {
      const succeeded = Array.isArray(payload.results)
        ? payload.results.filter((entry) => entry?.result?.ok).length
        : 0;
      console.log(`Local fulfillment worker processed ${payload.processed} job(s), ${succeeded} succeeded.`);
    }
  } catch (error) {
    const code = error instanceof Error && "cause" in error
      ? error.cause?.code
      : undefined;
    if (code !== "ECONNREFUSED") {
      console.error("Local fulfillment worker check failed.");
    }
  } finally {
    running = false;
  }
}

const timer = setInterval(tick, 3_000);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopped = true;
    clearInterval(timer);
    void database.end({ timeout: 1 }).finally(() => process.exit(0));
  });
}

void tick();
