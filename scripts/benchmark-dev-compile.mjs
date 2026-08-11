import { spawn } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { performance } from "node:perf_hooks";

const engine = process.argv.includes("--turbopack") ? "turbopack" : "webpack";
const requestedRoutes = process.argv.filter((value) => value.startsWith("/"));
const routes = requestedRoutes.length
  ? requestedRoutes
  : ["/admin", "/admin/products", "/admin/orders", "/admin/activity", "/products"];
const workspace = process.cwd();
const nextBin = path.join(workspace, "node_modules", "next", "dist", "bin", "next");
const port = 3101;

function waitForPortClosed(targetPort, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const probe = () => {
      const socket = net.createConnection({ host: "127.0.0.1", port: targetPort });
      socket.setTimeout(250);
      socket.once("connect", () => {
        socket.destroy();
        if (Date.now() >= deadline) reject(new Error(`Port ${targetPort} did not close`));
        else setTimeout(probe, 150);
      });
      const closed = () => {
        socket.destroy();
        resolve();
      };
      socket.once("error", closed);
      socket.once("timeout", closed);
    };
    probe();
  });
}

function waitUntilReady(child, output, timeoutMs = 90_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Dev server readiness timed out")), timeoutMs);
    const inspect = () => {
      if (/Ready in|Local:/i.test(output.text)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", inspect);
    child.stderr.on("data", inspect);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Dev server exited before readiness (${code ?? "signal"})`));
    });
  });
}

async function stopChild(child) {
  if (child.exitCode != null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  if (child.exitCode == null) child.kill("SIGKILL");
}

async function benchmarkRoute(route, index) {
  const slug = route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home";
  const distDir = `.next-benchmark-${engine}-${slug}`;
  const absoluteDist = path.resolve(workspace, distDir);
  if (!absoluteDist.startsWith(`${path.resolve(workspace)}${path.sep}`)) {
    throw new Error("Refusing to clear a benchmark cache outside the workspace");
  }
  await rm(absoluteDist, { force: true, recursive: true });
  await waitForPortClosed(port + index);

  const output = { text: "" };
  const child = spawn(process.execPath, [
    nextBin,
    "dev",
    engine === "turbopack" ? "--turbopack" : "--webpack",
    "--port",
    String(port + index),
  ], {
    cwd: workspace,
    env: {
      ...process.env,
      DEV_BYPASS_ADMIN_AUTH: "true",
      NEXT_DIST_DIR: distDir,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const collect = (chunk) => { output.text += chunk.toString(); };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);

  try {
    await waitUntilReady(child, output);
    const startedAt = performance.now();
    const response = await fetch(`http://127.0.0.1:${port + index}${route}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(120_000),
    });
    const body = await response.arrayBuffer();
    const elapsedMs = Math.round(performance.now() - startedAt);
    await new Promise((resolve) => setTimeout(resolve, 250));
    const terminalLine = output.text.split(/\r?\n/).findLast((line) => line.includes(` ${route} `))?.trim() ?? "";
    return { route, elapsedMs, bytes: body.byteLength, status: response.status, terminalLine };
  } finally {
    await stopChild(child);
  }
}

const generatedConfigFiles = ["next-env.d.ts", "tsconfig.json"];
const generatedConfigSnapshots = new Map(await Promise.all(generatedConfigFiles.map(async (file) => [
  file,
  await readFile(path.join(workspace, file), "utf8"),
])));
const results = [];
try {
  for (const [index, route] of routes.entries()) {
    try {
      results.push(await benchmarkRoute(route, index));
    } catch (error) {
      results.push({ route, error: error instanceof Error ? error.message : String(error) });
    }
  }
} finally {
  await Promise.all(Array.from(generatedConfigSnapshots, ([file, contents]) => (
    writeFile(path.join(workspace, file), contents, "utf8")
  )));
}

console.log(JSON.stringify({ engine, results }, null, 2));
