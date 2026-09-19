import { lstat, mkdir, readlink, symlink } from "node:fs/promises";
import path from "node:path";

async function ensureJunction(linkPath, targetPath) {
  try {
    const stats = await lstat(linkPath);
    if (stats.isSymbolicLink()) {
      const linkedPath = path.resolve(
        path.dirname(linkPath),
        await readlink(linkPath),
      );
      if (linkedPath.toLowerCase() === targetPath.toLowerCase()) return;
    }
    throw new Error(`Unexpected path where a junction is required: ${linkPath}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }

  await mkdir(path.dirname(linkPath), { recursive: true });
  await symlink(targetPath, linkPath, "junction");
}

export async function prepareNextCache(workspace) {
  const localAppData = process.env.LOCALAPPDATA;
  if (process.platform !== "win32" || process.env.VERCEL || !localAppData) {
    return {
      distDir: ".next",
      distRoot: path.join(workspace, ".next"),
    };
  }

  // Keep Next.js output away from OneDrive cloud reparse points on Windows.
  const distDir = ".next-local";
  const distRoot = path.join(localAppData, "acc-re", "next-cache");

  await mkdir(distRoot, { recursive: true });
  await ensureJunction(path.join(workspace, distDir), distRoot);

  return { distDir, distRoot };
}
