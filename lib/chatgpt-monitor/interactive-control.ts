export function parseInteractiveControl(raw: string): "check" | "cancel" | null {
  if (!raw || raw.length > 1024) return null;
  try {
    // Windows PowerShell 5.1 writes a UTF-8 BOM with Set-Content -Encoding utf8.
    const value: unknown = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const action = (value as { action?: unknown }).action;
    return action === "check" || action === "cancel" ? action : null;
  } catch { return null; }
}
