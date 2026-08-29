import { mkdir, readdir, rm, stat } from "node:fs/promises";
import net from "node:net";
import path from "node:path";

const workspace = path.resolve(process.cwd());
const devPort = Number(process.env.PORT ?? 3000);

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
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

if (Number.isInteger(devPort) && devPort > 0 && devPort <= 65535 && await isPortOpen(devPort)) {
  throw new Error(
    `Refusing to remove generated files while port ${devPort} is active. Stop the dev server first.`,
  );
}

const entries = await readdir(workspace, { withFileTypes: true });
const targets = entries.filter((entry) => (
  ((entry.isDirectory() || entry.isSymbolicLink())
    && (entry.name === ".next" || entry.name.startsWith(".next-")))
  || (entry.isFile() && (entry.name.endsWith(".log") || entry.name.endsWith(".tsbuildinfo")))
));

let removedBytes = 0;
for (const entry of targets) {
  const target = path.resolve(workspace, entry.name);
  if (path.dirname(target) !== workspace) {
    throw new Error(`Refusing to clean outside the workspace: ${target}`);
  }
  if (entry.name === ".next-local" && entry.isSymbolicLink()) {
    const localAppData = process.env.LOCALAPPDATA
      ? path.resolve(process.env.LOCALAPPDATA)
      : null;
    const localCache = localAppData
      ? path.resolve(localAppData, "acc-re", "next-cache")
      : null;
    const relativeCachePath = localAppData && localCache
      ? path.relative(localAppData, localCache)
      : "";
    if (!localCache || relativeCachePath.toLowerCase() !== path.join("acc-re", "next-cache").toLowerCase()) {
      throw new Error("Refusing to clean an unexpected .next-local junction target.");
    }
    await rm(localCache, { force: true, maxRetries: 3, recursive: true, retryDelay: 200 });
    await mkdir(localCache, { recursive: true });
    continue;
  }
  if (entry.isFile()) removedBytes += (await stat(target)).size;
  await rm(target, { force: true, maxRetries: 3, recursive: entry.isDirectory(), retryDelay: 200 });
}

console.log(`Removed ${targets.length} generated target(s) and ${Math.round(removedBytes / 1024)} KiB of root logs/build metadata.`);
