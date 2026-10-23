export class MonitorInputError extends Error {}

export function validateMonitorPassword(value: unknown): string | null {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 1024 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new MonitorInputError("Mật khẩu ChatGPT không hợp lệ hoặc dài quá 1.024 ký tự.");
  }
  return value;
}

export function parseCredentialImport(input: unknown) {
  if (typeof input !== "string" || Buffer.byteLength(input, "utf8") > 256 * 1024) {
    throw new MonitorInputError("Danh sách không hợp lệ hoặc vượt quá 256 KB.");
  }
  const lines = input.split(/\r?\n/).map((line, i) => ({ line, row: i + 1 })).filter(({ line }) => line.trim());
  if (!lines.length || lines.length > 500) throw new MonitorInputError("Mỗi lần nhập từ 1 đến 500 tài khoản.");
  const seen = new Set<string>();
  return lines.map(({ line, row }) => {
    // A tab delimiter also supports passwords containing a literal pipe.
    const parts = line.split(line.includes("\t") ? "\t" : "|");
    const email = parts[0]?.trim().toLowerCase();
    const password = parts[1]; // Never trim or log passwords.
    if (parts.length < 2 || parts.length > 3 || !/^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(email) || email.length > 254
      || !password || password.length > 1024 || /[\u0000-\u001f]/.test(password)) {
      throw new MonitorInputError(`Dòng ${row}: dùng email|mật khẩu hoặc email|mật khẩu|2FA. Có thể dùng dấu tab nếu mật khẩu chứa dấu |.`);
    }
    if (seen.has(email)) throw new MonitorInputError(`Dòng ${row}: email bị trùng trong danh sách.`);
    seen.add(email);
    return { email, password, totpInput: parts[2]?.trim() || undefined, row };
  });
}
