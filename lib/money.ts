export function parseMoneyInput(value: unknown) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const raw = value.trim().toLowerCase();

  if (!raw) {
    return null;
  }

  const multiplier =
    raw.endsWith("k") || raw.endsWith("nghìn") || raw.endsWith("ngan")
      ? 1000
      : 1;
  const withoutUnit = raw
    .replace(/đ|vnd|vnđ|nghìn|ngan|k/g, "")
    .replace(/\s+/g, "");

  if (!withoutUnit) {
    return null;
  }

  const normalized = withoutUnit.includes(".") && withoutUnit.includes(",")
    ? withoutUnit.replace(/\./g, "").replace(",", ".")
    : withoutUnit.replace(/[.,]/g, "");
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  const inferredMultiplier =
    multiplier === 1 && /^[0-9]{1,3}$/.test(normalized) && parsed > 0
      ? 1000
      : multiplier;

  return Math.round(parsed * inferredMultiplier);
}

export function moneyInputHint() {
  return "Nhập 12, 12k, 12000 hoặc 12.000 đều lưu thành 12.000đ";
}
