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
  "Bảo hành 2 tháng",
  "Bảo hành 3 tháng",
  "Bảo hành 4 tháng",
  "Bảo hành full",
] as const;

export type WarrantyPolicy = (typeof WARRANTY_OPTIONS)[number];

export function isWarrantyPolicy(value: unknown): value is WarrantyPolicy {
  return typeof value === "string" && WARRANTY_OPTIONS.includes(value as WarrantyPolicy);
}

export function displayWarrantyPolicy(value: unknown): WarrantyPolicy | null {
  if (isWarrantyPolicy(value)) return value;
  if (typeof value !== "string" || !value.trim()) return null;

  const normalized = value.trim().toLowerCase();
  if (/kh[oô]ng|no warranty|without warranty/.test(normalized)) return "Không bảo hành";
  if (/login/.test(normalized)) return "Bảo hành login";
  if (/\b12\s*(h|hour|giờ)\b/.test(normalized)) return "Bảo hành 12h";
  if (/\b24\s*(h|hour|giờ)\b/.test(normalized)) return "Bảo hành 24h";
  if (/\b48\s*(h|hour|giờ)\b/.test(normalized)) return "Bảo hành 48h";
  if (/\b3\s*(ngày|day)\b/.test(normalized)) return "Bảo hành 3 ngày";
  if (/\b7\s*(ngày|day)\b/.test(normalized)) return "Bảo hành 7 ngày";
  if (/\b12\s*(ngày|day)\b/.test(normalized)) return "Bảo hành 12 ngày";
  if (/\b15\s*(ngày|day)\b/.test(normalized)) return "Bảo hành 15 ngày";
  if (/\b2\s*(tháng|month)\b/.test(normalized)) return "Bảo hành 2 tháng";
  if (/\b3\s*(tháng|month)\b/.test(normalized)) return "Bảo hành 3 tháng";
  if (/\b4\s*(tháng|month)\b/.test(normalized)) return "Bảo hành 4 tháng";
  if (/full|toàn (bộ|phần)/.test(normalized)) return "Bảo hành full";
  return null;
}

export function normalizeWarrantyPolicy(value: unknown): WarrantyPolicy {
  return displayWarrantyPolicy(value) ?? "Không bảo hành";
}
