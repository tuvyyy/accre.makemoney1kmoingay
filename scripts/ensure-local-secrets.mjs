import { pathToFileURL } from "node:url";
import { backupLocalEnv, generatedSecrets, loadLocalEnv, parseEnvFile, updateEnvFile } from "./runtime-env.mjs";

export function ensureLocalSecrets({ backup = false, print = true } = {}) {
  loadLocalEnv();
  if (backup) backupLocalEnv();
  const updates = generatedSecrets(parseEnvFile());
  if (Object.keys(updates).length) updateEnvFile(updates);
  if (print) {
    for (const name of Object.keys(updates)) console.log(`Generated: ${name}`);
    if (!Object.keys(updates).length) console.log("Local secrets already present.");
  }
  return { ok: true, generated: Object.keys(updates) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) ensureLocalSecrets({ backup: true });
