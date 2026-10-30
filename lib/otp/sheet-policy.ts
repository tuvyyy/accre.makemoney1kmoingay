const DAY = 86_400_000;

export function sheetDate(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

export function sheetInstant(value: string, end = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const check = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(check.getTime()) || check.toISOString().slice(0, 10) !== value) return null;
  return new Date(`${value}T${end ? "23:59:59.999" : "00:00:00"}+07:00`).toISOString();
}

export function sheetUsage(start: string, end: string, now: number) {
  const from = Date.parse(start), to = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return {
    used: Math.max(0, Math.floor((Math.min(now, to) - from) / DAY)),
    remaining: Math.max(0, Math.ceil((to - Math.max(now, from)) / DAY)),
    upcoming: now < from,
  };
}
