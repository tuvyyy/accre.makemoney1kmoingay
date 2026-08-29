import { rm } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { prepareNextCache } from "./next-cache.mjs";

const cleanCache = process.argv.includes("--clean");
const forwardedArgs = process.argv.slice(2).filter((arg) => arg !== "--clean");
const portFlagIndex = forwardedArgs.findIndex((arg) => arg === "--port" || arg === "-p");
const port = portFlagIndex >= 0 ? Number(forwardedArgs[portFlagIndex + 1]) : 3000;

function isPortOpen(targetPort) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port: targetPort });
    const finish = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(700);
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Invalid dev server port.");
  process.exit(1);
}

if (await isPortOpen(port)) {
  console.error(`Port ${port} is already in use. The dev server may already be running.`);
  console.error("Use the existing server or stop it before running npm run dev again.");
  process.exit(1);
}

const workspace = process.cwd();
const { distDir, distRoot } = await prepareNextCache(workspace);
const devCache = path.join(distRoot, "dev");

if (cleanCache) {
  await rm(devCache, { force: true, maxRetries: 3, recursive: true, retryDelay: 200 });
  console.log("Cleared the Next.js dev cache.");
}

const nextBin = path.join(workspace, "node_modules", "next", "dist", "bin", "next");
const nodePath = [
  path.join(workspace, "node_modules"),
  process.env.NODE_PATH,
].filter(Boolean).join(path.delimiter);
const child = spawn(process.execPath, [nextBin, "dev", "--turbopack", ...forwardedArgs], {
  cwd: workspace,
  env: {
    ...process.env,
    NEXT_DIST_DIR: distDir,
    NODE_PATH: nodePath,
  },
  stdio: "inherit",
  windowsHide: true,
});
const workerBin = path.join(workspace, "scripts", "local-fulfillment-worker.mjs");
let worker;
let telegramTunnel;

async function waitForServerReady(timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function startWorkerWhenServerIsReady() {
  if (!(await waitForServerReady())) {
    console.error("Local background worker was not started because the dev server did not become ready.");
    return;
  }
  worker = spawn(
    process.execPath,
    ["--env-file=.env.local", workerBin, "--port", String(port)],
    { cwd: workspace, stdio: "inherit", windowsHide: true },
  );
  worker.once("error", (error) => console.error("Local background worker failed to start:", error));
}

void startWorkerWhenServerIsReady();

async function configureTelegramWebhook(publicUrl) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!token || !secret) return;

  let lastError = "UNKNOWN_ERROR";
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        allowed_updates: ["message", "callback_query"],
        drop_pending_updates: false,
        secret_token: secret,
        url: `${publicUrl}/api/telegram/webhook`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok && payload?.ok) {
      console.log(`Telegram webhook ready: ${publicUrl}/api/telegram/webhook`);
      return;
    }
    lastError = payload?.description ?? `HTTP_${response.status}`;
    if (attempt < 6) await new Promise((resolve) => setTimeout(resolve, attempt * 2_000));
  }
  throw new Error(lastError);
}

async function startTelegramTunnelWhenServerIsReady() {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim() || !process.env.TELEGRAM_WEBHOOK_SECRET?.trim()) return;
  if (!(await waitForServerReady())) {
    console.error("Telegram tunnel was not started because the dev server did not become ready.");
    return;
  }

  telegramTunnel = spawn(
    "ngrok",
    ["http", String(port), "--log", "stdout", "--log-format", "json"],
    { cwd: workspace, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  let output = "";
  let configured = false;
  const consume = (chunk) => {
    if (configured) return;
    output = `${output}${chunk.toString()}`.slice(-12_000);
    const match = output.match(/https:\/\/[a-z0-9.-]+\.ngrok(?:-free)?\.(?:app|dev)/i);
    if (!match) return;
    configured = true;
    console.log(`Telegram tunnel created: ${match[0]}`);
    void configureTelegramWebhook(match[0]).catch((error) => {
      console.error(`Telegram webhook setup failed (${error instanceof Error ? error.message : "UNKNOWN_ERROR"}).`);
    });
  };
  telegramTunnel.stdout?.on("data", consume);
  telegramTunnel.stderr?.on("data", consume);
  telegramTunnel.once("error", (error) => {
    console.error(
      error && typeof error === "object" && "code" in error && error.code === "ENOENT"
        ? "Telegram tunnel requires ngrok in PATH and an authenticated ngrok config."
        : `Telegram tunnel failed to start (${error instanceof Error ? error.message : "UNKNOWN_ERROR"}).`,
    );
  });
  telegramTunnel.once("exit", (code) => {
    if (!child.killed && code) console.error(`Telegram tunnel stopped unexpectedly (${code}).`);
  });
}

void startTelegramTunnelWhenServerIsReady();

async function warmDevRoutes() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) break;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!(await isPortOpen(port))) return;

  const routes = [
    "/admin-login",
    "/admin",
    "/admin/orders",
    "/admin/products",
    "/admin/revenue",
    "/admin/payments",
    "/admin/fulfillment-jobs",
    "/admin/providers",
    "/admin/balances",
    "/admin/settings",
    "/products",
    "/",
  ];

  console.log("Warming frequently used routes in the background...");
  for (const route of routes) {
    try {
      await fetch(`http://127.0.0.1:${port}${route}`, {
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      // A later browser request can retry a route that did not finish warming.
    }
  }
  console.log("Dev route warmup finished.");
}

if (process.env.DEV_ROUTE_WARMUP === "true") {
  void warmDevRoutes();
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    worker?.kill(signal);
    telegramTunnel?.kill(signal);
    child.kill(signal);
  });
}

child.once("error", (error) => {
  console.error(error);
  process.exit(1);
});

child.once("exit", (code, signal) => {
  worker?.kill();
  telegramTunnel?.kill();
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
