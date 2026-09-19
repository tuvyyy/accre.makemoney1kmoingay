import { spawn } from "node:child_process";
import path from "node:path";
import { prepareNextCache } from "./next-cache.mjs";

const [command, ...forwardedArgs] = process.argv.slice(2);
if (!command) {
  console.error("Missing Next.js command.");
  process.exit(1);
}

const workspace = process.cwd();
const isVercel = Boolean(process.env.VERCEL);
const { distDir } = isVercel ? { distDir: ".next" } : await prepareNextCache(workspace);
const nextBin = path.join(workspace, "node_modules", "next", "dist", "bin", "next");
const nodePath = [
  path.join(workspace, "node_modules"),
  process.env.NODE_PATH,
].filter(Boolean).join(path.delimiter);
const child = spawn(process.execPath, [nextBin, command, ...forwardedArgs], {
  cwd: workspace,
  env: {
    ...process.env,
    ...(isVercel ? {} : { NEXT_DIST_DIR: distDir }),
    NODE_PATH: nodePath,
  },
  stdio: "inherit",
  windowsHide: true,
});

child.once("error", (error) => {
  console.error(error);
  process.exit(1);
});

child.once("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
