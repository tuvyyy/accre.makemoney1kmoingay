import assert from "node:assert/strict";
import { cpSync, globSync, mkdtempSync, mkdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { it, expect } from "vitest";
import nextConfig from "@/next.config";

it.each(["/api/admin/providers", "/api/cron/sync-providers"])("ships standalone sync scripts for %s", route => {
  const temporaryParent = path.resolve(os.tmpdir());
  const temporaryRoot = mkdtempSync(path.join(temporaryParent, "accre-provider-sync-package-"));
  try {
    const includes = nextConfig.outputFileTracingIncludes?.[route] ?? [];
    for (const file of globSync(includes, { cwd: process.cwd() })) {
      if (!statSync(file).isFile()) continue;
      const target = path.resolve(temporaryRoot, file);
      assert.ok(target.startsWith(`${temporaryRoot}${path.sep}`));
      mkdirSync(path.dirname(target), { recursive: true });
      cpSync(path.resolve(file), target);
    }
    // The subprocess must resolve postgres inside the deployment, without the
    // repository's node_modules or Next's webpack bundle available as a fallback.
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import assert from 'node:assert/strict';
      import { pathToFileURL } from 'node:url';
      import path from 'node:path';
      const root = pathToFileURL(path.join(process.cwd(), 'node_modules', 'postgres') + path.sep).href;
      assert.ok(import.meta.resolve('postgres').startsWith(root));
      const { default: postgres } = await import('postgres');
      const { createDataClient } = await import('./scripts/postgres-data-client.mjs');
      assert.equal(typeof postgres, 'function');
      assert.equal(typeof createDataClient, 'function');
      console.log('Provider sync package loads without external dependencies.');
    `], { cwd: temporaryRoot, env: { ...process.env, NODE_PATH: "" }, encoding: "utf8", timeout: 10_000, windowsHide: true });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Provider sync package loads");
    for (const source of ["sunnycapcut", "canboso", "roboticvn", "nastele"]) {
      const entry = spawnSync(process.execPath, [`scripts/sync-${source}.mjs`], {
        cwd: temporaryRoot, encoding: "utf8", timeout: 10_000, windowsHide: true,
        env: { ...process.env, NODE_PATH: "", DATABASE_URL: "", SUNNYCAPCUT_API_KEY: "", CANBOSO_API_KEY: "", ROBOTICVN_API_KEY: "", NASTELE_API_KEY: "" },
      });
      // Reaching the configuration check proves all script imports resolved.
      // Empty credentials also prevent this test from contacting a live source.
      expect(entry.status).toBe(1);
      expect(entry.stderr).toContain("Missing DATABASE_URL");
      expect(entry.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    }
  } finally {
    // Validate the exact disposable directory before recursive cleanup on Windows.
    assert.equal(path.dirname(path.resolve(temporaryRoot)), temporaryParent);
    assert.ok(path.basename(temporaryRoot).startsWith("accre-provider-sync-package-"));
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}, 30_000);
