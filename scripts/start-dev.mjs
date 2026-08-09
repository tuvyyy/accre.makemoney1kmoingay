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
const worker = spawn(
  process.execPath,
  ["--env-file=.env.local", workerBin, "--port", String(port)],
  { cwd: workspace, stdio: "inherit", windowsHide: true },
);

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
    worker.kill(signal);
    child.kill(signal);
  });
}

child.once("error", (error) => {
  console.error(error);
  process.exit(1);
});

child.once("exit", (code, signal) => {
  worker.kill();
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
