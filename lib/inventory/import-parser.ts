export type ParsedInventoryCredential = {
  account: string;
  password: string;
  twoFactor: string | null;
  content: string;
};

export type ParsedInventoryLine =
  | { ok: true; line: number; credential: ParsedInventoryCredential }
  | { ok: false; line: number; message: string };

function clean(value: string) {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

export function maskInventoryAccount(account: string) {
  const at = account.indexOf("@");
  if (at <= 1) return account.length > 3 ? `${account.slice(0, 2)}***` : "***";
  const local = account.slice(0, at);
  const domain = account.slice(at);
  return `${local.slice(0, Math.min(3, local.length))}***${domain}`.slice(0, 180);
}

export function parseInventoryImport(input: string): ParsedInventoryLine[] {
  const output: ParsedInventoryLine[] = [];
  const lines = input.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index]?.trim() ?? "";
    if (!raw) continue;
    const line = index + 1;
    if (raw.length > 4_000) {
      output.push({ ok: false, line, message: "Dữ liệu vượt quá giới hạn" });
      continue;
    }
    const [accountRaw = "", passwordRaw = "", twoFactorRaw = "", ...extra] = raw.split("|");
    const account = clean(accountRaw);
    const password = clean(passwordRaw);
    const twoFactor = clean(twoFactorRaw) || null;
    if (!account) {
      output.push({ ok: false, line, message: "Thiếu tài khoản" });
      continue;
    }
    if (!password) {
      output.push({ ok: false, line, message: "Thiếu mật khẩu" });
      continue;
    }
    if (extra.length > 0) {
      output.push({ ok: false, line, message: "Sai định dạng email|password|2fa" });
      continue;
    }
    const content = [
      `Tài khoản: ${account}`,
      `Mật khẩu: ${password}`,
      ...(twoFactor ? [`Mã 2FA: ${twoFactor}`] : []),
    ].join("\n");
    output.push({ ok: true, line, credential: { account, password, twoFactor, content } });
  }

  return output;
}
