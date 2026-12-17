import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOTS = [
  "app",
  "components",
  "lib",
  "scripts",
  "supabase",
  "docs",
  "tests",
  "types",
  "public",
  ".env.example",
  "package.json",
  "package-lock.json",
  "next.config.ts",
  "tailwind.config.ts",
  "vitest.config.ts",
];
const SKIP = new Set([
  "node_modules",
  ".git",
  ".next",
  ".next-local",
  "cache",
  "coverage",
]);
const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".json",
  ".sql",
  ".md",
  ".html",
  ".txt",
  ".map",
  ".svg",
  ".yml",
  ".yaml",
  ".toml",
  ".xml",
]);
const rules = [
  { name: "public secret env", pattern: /NEXT_PUBLIC_(?:SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|PAYOS_API_KEY|PAYOS_CHECKSUM_KEY|SUMISTORE_API_ID|GPT_GIA_RE_API_KEY|HIT_MEOW_API_KEY|SUNNYCAPCUT_API_KEY|NASTELE_API_KEY|ROBOTICVN_API_KEY|LEHAI_PREMIUM_API_KEY|VIOTP_API_TOKEN|ADMIN_ACTION_SECRET|CRON_SECRET|JWT_SECRET|DELIVERY_ENCRYPTION_KEY_V1)/g },
  { name: "Supabase/JWT token", pattern: /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g },
  { name: "Supabase secret key", pattern: /\bsb_(?:secret|service_role)_[A-Za-z0-9_-]{20,}\b/g },
  { name: "provider API key", pattern: /\b(?:tgb|tsk)_[A-Za-z0-9]{20,}\b/g },
  { name: "RoboticVN API key", pattern: /\bapk_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\b/gi },
  { name: "LeHai Premium API key", pattern: /\btgb[A-Z0-9]{20,}\b/g },
  { name: "generic API key", pattern: /\bapi_[a-fA-F0-9]{24,}\b/g },
  { name: "database URL with credentials", pattern: /postgres(?:ql)?:\/\/[^\s:@]+:[^\s@]+@[^\s"']+/gi },
  { name: "private key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: "hardcoded server secret", pattern: /(?:PAYOS_API_KEY|PAYOS_CHECKSUM_KEY|ADMIN_ACTION_SECRET|CRON_SECRET|JWT_SECRET|DELIVERY_ENCRYPTION_KEY_V1|BUYER_API_KEY|CANBOSO_API_KEY|SUMISTORE_API_KEY|HIT_MEOW_API_KEY|NASTELE_API_KEY|ROBOTICVN_API_KEY|LEHAI_PREMIUM_API_KEY|VIOTP_API_TOKEN)\s*[:=]\s*["'][^"'\s]{12,}["']/g },
];

function filesUnder(target) {
  try {
    if (!statSync(target).isDirectory()) return [target];
  } catch { return []; }
  const files = [];
  for (const name of readdirSync(target)) {
    if (SKIP.has(name)) continue;
    files.push(...filesUnder(path.join(target, name)));
  }
  return files;
}

const findings = [];
for (const root of ROOTS) {
  for (const file of filesUnder(path.resolve(root))) {
    if (!TEXT_EXTENSIONS.has(path.extname(file))) continue;
    let content;
    try { content = readFileSync(file, "utf8"); } catch { continue; }
    for (const rule of rules) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(content)) findings.push(`${path.relative(process.cwd(), file)}: ${rule.name}`);
    }
  }
}

if (findings.length) {
  console.error(`Secret scan failed:\n${findings.join("\n")}`);
  process.exit(1);
}
console.log("Secret scan passed.");
