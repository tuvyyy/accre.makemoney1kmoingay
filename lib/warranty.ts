export const WARRANTY_OPTIONS = [
  "Không bảo hành",
  "Bảo hành login",
  "Bảo hành 12h",
  "Bảo hành 24h",
  "Bảo hành 48h",
  "Bảo hành 3 ngày",
  "Bảo hành 7 ngày",
  "Bảo hành 12 ngày",
  "Bảo hành 15 ngày",
  "Bảo hành 1 tháng",
  "Bảo hành 2 tháng",
  "Bảo hành 3 tháng",
  "Bảo hành 4 tháng",
  "Bảo hành 6 tháng",
  "Bảo hành 10 tháng",
  "Bảo hành 1 năm",
  "Bảo hành full",
] as const;

export const units = ["giờ", "ngày", "tháng", "năm"] as const;
export type WarrantyPolicy = (typeof WARRANTY_OPTIONS)[number] | `Bảo hành ${number}${"h" | " ngày" | " tháng" | " năm"}`;
export const remedies = ["Đổi sản phẩm mới", "Khắc phục sự cố", "Bù thời gian sử dụng", "Hoàn tiền theo thời gian còn lại", "Hoàn tiền toàn bộ"] as const;
export type WarrantyTerms = { usage: string | null; remedies: string[]; conditions: string };

export function termMinutes(value: unknown): number | null {
  const match = typeof value === "string" && /^([1-9]\d{0,4})(h| ngày| tháng| năm)$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * ({ h: 60, " ngày": 1440, " tháng": 43200, " năm": 525600 }[match[2]] ?? 0);
  return minutes <= 10 * 525600 ? minutes : null;
}

export function validTerms(input: unknown): input is WarrantyTerms {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  const t = input as WarrantyTerms;
  return Object.keys(t).every(key => ["usage", "conditions", "remedies"].includes(key))
    && (t.usage === null || termMinutes(t.usage) !== null)
    && typeof t.conditions === "string" && t.conditions.length <= 1200
    && Array.isArray(t.remedies) && new Set(t.remedies).size === t.remedies.length
    && t.remedies.every(item => remedies.some(label => item === label));
}

export function coverageMinutes(policy: string, usage?: string | null) {
  if (policy === "Bảo hành full") return termMinutes(usage);
  if (policy === "Không bảo hành") return 0;
  return termMinutes(policy.replace(/^Bảo hành /, ""));
}

export function shortTerm(text: string) {
  return text.replace(/^Bảo hành /, "").replace(/^(\d+)h$/, "$1 giờ");
}

export function policyLabel(policy: string, usage?: string | null) {
  return policy === "Bảo hành full" && usage ? "Bảo hành trọn gói " + shortTerm(usage) : policy;
}

export type WarrantyDefinition =
  | { kind: "NONE" }
  | { kind: "LOGIN" }
  | { kind: "DURATION"; durationMinutes: number }
  | { kind: "FULL" };

export type WarrantyWindow = {
  startedAt: Date;
  expiresAt: Date | null;
};

export function isWarrantyPolicy(value: unknown): value is WarrantyPolicy {
  return typeof value === "string" && (WARRANTY_OPTIONS.some(option => option === value)
    || (value.startsWith("Bảo hành ") && termMinutes(value.slice("Bảo hành ".length)) !== null));
}

export function displayWarrantyPolicy(value: unknown): WarrantyPolicy | null {
  if (isWarrantyPolicy(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;

  const normalized = value.trim().toLowerCase();
  if (/kh[oô]ng|no warranty|without warranty/.test(normalized)) return "Không bảo hành";
  if (/login/.test(normalized)) return "Bảo hành login";
  const duration = normalized.match(/(?<![\d.,-])\b([1-9]\d{0,4})\s*(hours?|h|giờ|ngày|days?|tháng|months?|năm|years?)(?![\p{L}\d])/u);
  if (duration) {
    const suffix = /^(h|giờ)/.test(duration[2]) ? "h" : /^(ngày|day)/.test(duration[2]) ? " ngày" : /^(tháng|month)/.test(duration[2]) ? " tháng" : " năm";
    const label = `Bảo hành ${duration[1]}${suffix}`;
    if (isWarrantyPolicy(label)) return label;
  }
  if (/full|toàn (bộ|phần)/.test(normalized)) return "Bảo hành full";
  return null;
}

export function normalizeWarrantyPolicy(value: unknown): WarrantyPolicy {
  return displayWarrantyPolicy(value) ?? "Không bảo hành";
}

export function getWarrantyDefinition(value: unknown): WarrantyDefinition {
  const policy = normalizeWarrantyPolicy(value);
  const minutes = coverageMinutes(policy);
  if (minutes) return { kind: "DURATION", durationMinutes: minutes };
  switch (policy) {
    case "Bảo hành login": return { kind: "LOGIN" };
    case "Bảo hành full": return { kind: "FULL" };
    default: return { kind: "NONE" };
  }
}

export function resolveWarrantyWindow(value: unknown, deliveredAt: Date, usage?: string | null): WarrantyWindow {
  const definition = getWarrantyDefinition(value);
  if (definition.kind === "NONE") {
    return { startedAt: deliveredAt, expiresAt: deliveredAt };
  }
  const minutes = definition.kind === "DURATION" ? definition.durationMinutes : definition.kind === "FULL" ? termMinutes(usage) : null;
  if (!minutes) {
    return { startedAt: deliveredAt, expiresAt: null };
  }
  return {
    startedAt: deliveredAt,
    expiresAt: new Date(deliveredAt.getTime() + minutes * 60_000),
  };
}
